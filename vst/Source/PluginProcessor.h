#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_dsp/juce_dsp.h>
#include <vector>

//==============================================================================
// Circular delay line with cubic Hermite interpolation
struct DelayLine
{
    std::vector<float> buf;
    int size = 0;
    int w = 0;

    void prepare (int numSamples)
    {
        size = juce::jmax (8, numSamples);
        buf.assign ((size_t) size, 0.0f);
        w = 0;
    }

    void push (float x)
    {
        buf[(size_t) w] = x;
        if (++w >= size) w = 0;
    }

    // delay in samples (>= 1)
    float read (float delay) const
    {
        float rp = (float) w - delay;
        while (rp < 0.0f) rp += (float) size;

        const int i1 = (int) rp;
        const float f = rp - (float) i1;
        const int i0 = (i1 - 1 + size) % size;
        const int i2 = (i1 + 1) % size;
        const int i3 = (i1 + 2) % size;

        const float y0 = buf[(size_t) i0], y1 = buf[(size_t) (i1 % size)], y2 = buf[(size_t) i2], y3 = buf[(size_t) i3];
        const float c1 = 0.5f * (y2 - y0);
        const float c2 = y0 - 2.5f * y1 + 2.0f * y2 - 0.5f * y3;
        const float c3 = 0.5f * (y3 - y0) + 1.5f * (y1 - y2);
        return ((c3 * f + c2) * f + c1) * f + y1;
    }
};

// Schroeder allpass used for diffusion
struct Allpass
{
    std::vector<float> buf;
    int idx = 0;
    float g = 0.0f;

    void prepare (int n)
    {
        buf.assign ((size_t) juce::jmax (1, n), 0.0f);
        idx = 0;
    }

    float process (float x)
    {
        const float d = buf[(size_t) idx];
        const float v = x - g * d;
        const float y = d + g * v;
        buf[(size_t) idx] = v;
        if (++idx >= (int) buf.size()) idx = 0;
        return y;
    }
};

//==============================================================================
class EchoForgeAudioProcessor : public juce::AudioProcessor
{
public:
    EchoForgeAudioProcessor();
    ~EchoForgeAudioProcessor() override = default;

    void prepareToPlay (double sampleRate, int samplesPerBlock) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported (const BusesLayout& layouts) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return "EchoForge Delay"; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 10.0; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}

    void getStateInformation (juce::MemoryBlock& destData) override;
    void setStateInformation (const void* data, int sizeInBytes) override;

    juce::AudioProcessorValueTreeState apvts;

private:
    static juce::AudioProcessorValueTreeState::ParameterLayout createLayout();

    float get (const char* id) const { return apvts.getRawParameterValue (id)->load(); }

    double sr = 44100.0;

    DelayLine delayL, delayR;
    Allpass apL1, apL2, apR1, apR2;

    juce::dsp::StateVariableTPTFilter<float> hp, lp;

    juce::SmoothedValue<float> timeLSm, timeRSm, fbSm, mixSm, outSm, freezeSm;

    float lfoPhase = 0.0f, flutterPhase = 0.0f;
    float env = 0.0f;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (EchoForgeAudioProcessor)
};
