#include "AudioConverter.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>

namespace lingo {
namespace {

constexpr std::uint16_t kFormatPcm = 1;
constexpr std::uint16_t kFormatFloat = 3;
constexpr std::uint16_t kFormatExtensible = 0xFFFE;

std::uint16_t read_u16(std::string_view bytes, std::size_t at) {
    return static_cast<std::uint16_t>(
        static_cast<unsigned char>(bytes[at]) |
        (static_cast<unsigned char>(bytes[at + 1]) << 8));
}

std::uint32_t read_u32(std::string_view bytes, std::size_t at) {
    return static_cast<std::uint32_t>(read_u16(bytes, at)) |
           (static_cast<std::uint32_t>(read_u16(bytes, at + 2)) << 16);
}

// Converts one little-endian sample to a float in [-1, 1].
float read_sample(const char* p, std::uint16_t format, std::uint16_t bits) {
    const auto* u = reinterpret_cast<const unsigned char*>(p);
    if (format == kFormatFloat) {
        std::uint32_t raw = static_cast<std::uint32_t>(u[0]) | (static_cast<std::uint32_t>(u[1]) << 8) |
                            (static_cast<std::uint32_t>(u[2]) << 16) | (static_cast<std::uint32_t>(u[3]) << 24);
        float value = 0.0f;
        std::memcpy(&value, &raw, sizeof value);
        if (!std::isfinite(value)) return 0.0f;
        return std::clamp(value, -1.0f, 1.0f);
    }
    switch (bits) {
        case 8:  // 8-bit WAV is unsigned, centred on 128.
            return (static_cast<float>(u[0]) - 128.0f) / 128.0f;
        case 16: {
            const auto v = static_cast<std::int16_t>(u[0] | (u[1] << 8));
            return static_cast<float>(v) / 32768.0f;
        }
        case 24: {
            std::int32_t v = u[0] | (u[1] << 8) | (u[2] << 16);
            if (v & 0x800000) v -= 0x1000000;
            return static_cast<float>(v) / 8388608.0f;
        }
        default: {  // 32
            std::uint32_t raw = static_cast<std::uint32_t>(u[0]) | (static_cast<std::uint32_t>(u[1]) << 8) |
                                (static_cast<std::uint32_t>(u[2]) << 16) | (static_cast<std::uint32_t>(u[3]) << 24);
            std::int32_t v = 0;
            std::memcpy(&v, &raw, sizeof v);
            return static_cast<float>(static_cast<double>(v) / 2147483648.0);
        }
    }
}

}  // namespace

DecodedAudio decode_wav(std::string_view bytes) {
    if (bytes.empty()) {
        throw EmptyAudioError("The recording is empty.");
    }
    if (bytes.size() < 12 || bytes.substr(0, 4) != "RIFF" || bytes.substr(8, 4) != "WAVE") {
        throw AudioFormatError("The recording must be a WAV file.");
    }

    bool haveFormat = false;
    std::uint16_t format = 0;
    std::uint16_t channels = 0;
    std::uint32_t sampleRate = 0;
    std::uint16_t blockAlign = 0;
    std::uint16_t bits = 0;
    std::string_view data;
    bool haveData = false;

    // Walk the chunks. Sizes come from the file, so check every one against what is really there.
    std::size_t at = 12;
    while (at + 8 <= bytes.size()) {
        const auto id = bytes.substr(at, 4);
        const std::size_t declared = read_u32(bytes, at + 4);
        const std::size_t body = at + 8;
        const std::size_t available = bytes.size() - body;

        if (id == "fmt ") {
            if (declared < 16 || declared > available) {
                throw AudioFormatError("The WAV file has a broken format header.");
            }
            format = read_u16(bytes, body);
            channels = read_u16(bytes, body + 2);
            sampleRate = read_u32(bytes, body + 4);
            blockAlign = read_u16(bytes, body + 12);
            bits = read_u16(bytes, body + 14);
            if (format == kFormatExtensible && declared >= 26) {
                format = read_u16(bytes, body + 24);  // first two bytes of the sub-format GUID
            }
            haveFormat = true;
        } else if (id == "data") {
            // Streaming writers sometimes leave the size as 0 or 0xFFFFFFFF: use what we have.
            data = bytes.substr(body, std::min(declared, available));
            haveData = true;
            break;
        }

        const std::size_t padded = declared + (declared & 1u);
        if (padded > available) break;
        at = body + padded;
    }

    if (!haveFormat || !haveData) {
        throw AudioFormatError("The WAV file is missing its format or data section.");
    }
    const bool intPcm = format == kFormatPcm && (bits == 8 || bits == 16 || bits == 24 || bits == 32);
    const bool floatPcm = format == kFormatFloat && bits == 32;
    if (!intPcm && !floatPcm) {
        throw AudioFormatError("Unsupported WAV encoding: use PCM (8/16/24/32-bit) or 32-bit float.");
    }
    if (channels < 1 || channels > 8) {
        throw AudioFormatError("Unsupported channel count in the WAV file.");
    }
    if (sampleRate < 8000 || sampleRate > 192000) {
        throw AudioFormatError("Unsupported sample rate in the WAV file.");
    }
    const std::size_t bytesPerSample = bits / 8u;
    if (blockAlign != channels * bytesPerSample) {
        throw AudioFormatError("The WAV file has an inconsistent block size.");
    }

    const std::size_t frames = data.size() / blockAlign;
    if (frames == 0) {
        throw EmptyAudioError("The recording is empty.");
    }

    DecodedAudio audio;
    audio.sampleRate = static_cast<int>(sampleRate);
    audio.channels = channels;
    audio.samples.resize(frames * channels);
    for (std::size_t i = 0; i < audio.samples.size(); ++i) {
        audio.samples[i] = read_sample(data.data() + i * bytesPerSample, format, bits);
    }
    return audio;
}

std::vector<float> to_whisper_input(const DecodedAudio& audio) {
    const std::size_t frames = audio.frames();
    if (frames == 0) {
        throw EmptyAudioError("The recording is empty.");
    }

    // 1. Mix down to mono.
    std::vector<float> mono(frames);
    const auto channels = static_cast<std::size_t>(audio.channels);
    for (std::size_t f = 0; f < frames; ++f) {
        float sum = 0.0f;
        for (std::size_t c = 0; c < channels; ++c) sum += audio.samples[f * channels + c];
        mono[f] = sum / static_cast<float>(channels);
    }
    if (audio.sampleRate == kWhisperSampleRate) return mono;

    const double ratio = static_cast<double>(audio.sampleRate) / kWhisperSampleRate;

    // 2. When downsampling, smooth first with a moving average about one output
    //    sample wide, so high frequencies don't fold back as noise.
    if (ratio > 1.5) {
        const auto width = static_cast<std::size_t>(std::lround(ratio));
        std::vector<float> smoothed(frames);
        double running = 0.0;
        for (std::size_t i = 0; i < frames; ++i) {
            running += mono[i];
            if (i >= width) running -= mono[i - width];
            smoothed[i] = static_cast<float>(running / static_cast<double>(std::min(i + 1, width)));
        }
        mono.swap(smoothed);
    }

    // 3. Linear interpolation onto the 16 kHz grid.
    const auto outFrames = static_cast<std::size_t>(static_cast<double>(frames) / ratio);
    std::vector<float> out(std::max<std::size_t>(outFrames, 1));
    for (std::size_t i = 0; i < out.size(); ++i) {
        const double position = static_cast<double>(i) * ratio;
        const auto left = std::min(static_cast<std::size_t>(position), frames - 1);
        const auto right = std::min(left + 1, frames - 1);
        const auto t = static_cast<float>(position - static_cast<double>(left));
        out[i] = mono[left] + (mono[right] - mono[left]) * t;
    }
    return out;
}

std::vector<float> wav_to_whisper_input(std::string_view bytes) {
    return to_whisper_input(decode_wav(bytes));
}

}  // namespace lingo
