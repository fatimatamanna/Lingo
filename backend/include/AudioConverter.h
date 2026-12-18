#ifndef LINGO_AUDIO_CONVERTER_H
#define LINGO_AUDIO_CONVERTER_H

#include <stdexcept>
#include <string_view>
#include <vector>

namespace lingo {

// whisper.cpp only accepts 16 kHz mono float samples in [-1, 1].
constexpr int kWhisperSampleRate = 16000;

// Base class for every problem with an uploaded recording.
class AudioError : public std::runtime_error {
public:
    using std::runtime_error::runtime_error;
};

// The recording has no samples at all.
class EmptyAudioError : public AudioError {
public:
    using AudioError::AudioError;
};

// The bytes are not a WAV file, or use an encoding we cannot read.
class AudioFormatError : public AudioError {
public:
    using AudioError::AudioError;
};

// Samples straight out of a WAV file, interleaved by channel, scaled to [-1, 1].
struct DecodedAudio {
    std::vector<float> samples;
    int sampleRate = 0;
    int channels = 0;

    std::size_t frames() const {
        return channels > 0 ? samples.size() / static_cast<std::size_t>(channels) : 0;
    }
};

// Reads a RIFF/WAVE file: integer PCM (8/16/24/32-bit) or 32-bit float,
// any sample rate, 1 to 8 channels. Throws EmptyAudioError or AudioFormatError.
DecodedAudio decode_wav(std::string_view bytes);

// Averages the channels into one and resamples to 16 kHz.
std::vector<float> to_whisper_input(const DecodedAudio& audio);

// decode_wav + to_whisper_input.
std::vector<float> wav_to_whisper_input(std::string_view bytes);

}  // namespace lingo

#endif
