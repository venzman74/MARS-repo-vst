#include "PluginProcessor.h"
#include "PluginEditor.h"

namespace
{
    // length of each note division in quarter-note beats
    struct Division { const char* name; float beats; };
    const Division kDivisions[] = {
        { "1/32",    0.125f },
        { "1/16T",   0.25f * 2.0f / 3.0f },
        { "1/16",    0.25f },
        { "1/16D",   0.25f * 1.5f },
        { "1/8T",    0.5f * 2.0f / 3.0f },
        { "1/8",     0.5f },
        { "1/8D",    0.5f * 1.5f },
        { "1/4T",    1.0f * 2.0f / 3.0f },
        { "1/4",     1.0f },
        { "1/4D",    1.5f },
        { "1/2T",    2.0f * 2.0f / 3.0f },
        { "1/2",     2.0f },
        { "1/2D",    3.0f },
        { "1/1",     4.0f },
    };
    constexpr int kNumDivisions = (int) (sizeof (kDivisions) / sizeof (kDivisions[0]));
    constexpr float kMaxDelaySeconds = 8.0f;
}

//==============================================================================
EchoForgeAudioProcessor::EchoForgeAudioProcessor()
    : AudioProcessor (BusesProperties()
                          .withInput  ("Input",  juce::AudioChannelSet::stereo(), true)
                          .withOutput ("Output", juce::AudioChannelSet::stereo(), true)),
      apvts (*this, nullptr, "STATE", createLayout())
{
}

juce::AudioProcessorValueTreeState::ParameterLayout EchoForgeAudioProcessor::createLayout()
{
    using namespace juce;
    using PID = ParameterID;
    std::vector<std::unique_ptr<RangedAudioParameter>> p;

    StringArray divs;
    for (auto& d : kDivisions) divs.add (d.name);

    auto pct = [] (float v, int) { return String (roundToInt (v * 100.0f)) + " %"; };
    auto ms  = [] (float v, int) { return String (v, 1) + " ms"; };
    auto hz  = [] (float v, int) { return v >= 1000.0f ? String (v / 1000.0f, 2) + " kHz" : String (roundToInt (v)) + " Hz"; };

    p.push_back (std::make_unique<AudioParameterBool> (PID { "sync", 1 }, "Tempo Sync", true));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "timeL", 1 }, "Time L",
                    NormalisableRange<float> (1.0f, 4000.0f, 0.01f, 0.35f), 375.0f,
                    AudioParameterFloatAttributes().withStringFromValueFunction (ms)));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "timeR", 1 }, "Time R",
                    NormalisableRange<float> (1.0f, 4000.0f, 0.01f, 0.35f), 500.0f,
                    AudioParameterFloatAttributes().withStringFromValueFunction (ms)));
    p.push_back (std::make_unique<AudioParameterChoice> (PID { "divL", 1 }, "Division L", divs, 6)); // 1/8D
    p.push_back (std::make_unique<AudioParameterChoice> (PID { "divR", 1 }, "Division R", divs, 8)); // 1/4
    p.push_back (std::make_unique<AudioParameterBool> (PID { "pingpong", 1 }, "Ping-Pong", false));
    p.push_back (std::make_unique<AudioParameterBool> (PID { "freeze", 1 }, "Freeze", false));

    p.push_back (std::make_unique<AudioParameterFloat> (PID { "fb", 1 }, "Feedback",
                    NormalisableRange<float> (0.0f, 1.0f, 0.001f), 0.45f,
                    AudioParameterFloatAttributes().withStringFromValueFunction (pct)));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "cross", 1 }, "Cross-Feedback",
                    NormalisableRange<float> (0.0f, 1.0f, 0.001f), 0.0f,
                    AudioParameterFloatAttributes().withStringFromValueFunction (pct)));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "lowcut", 1 }, "Low Cut",
                    NormalisableRange<float> (20.0f, 2000.0f, 1.0f, 0.4f), 80.0f,
                    AudioParameterFloatAttributes().withStringFromValueFunction (hz)));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "highcut", 1 }, "High Cut",
                    NormalisableRange<float> (500.0f, 20000.0f, 1.0f, 0.4f), 6000.0f,
                    AudioParameterFloatAttributes().withStringFromValueFunction (hz)));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "drive", 1 }, "Drive",
                    NormalisableRange<float> (0.0f, 1.0f, 0.001f), 0.2f,
                    AudioParameterFloatAttributes().withStringFromValueFunction (pct)));

    p.push_back (std::make_unique<AudioParameterFloat> (PID { "modRate", 1 }, "Mod Rate",
                    NormalisableRange<float> (0.05f, 10.0f, 0.01f, 0.5f), 0.6f,
                    AudioParameterFloatAttributes().withStringFromValueFunction ([] (float v, int) { return String (v, 2) + " Hz"; })));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "modDepth", 1 }, "Mod Depth",
                    NormalisableRange<float> (0.0f, 12.0f, 0.01f, 0.6f), 0.0f,
                    AudioParameterFloatAttributes().withStringFromValueFunction (ms)));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "diffusion", 1 }, "Diffusion",
                    NormalisableRange<float> (0.0f, 1.0f, 0.001f), 0.0f,
                    AudioParameterFloatAttributes().withStringFromValueFunction (pct)));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "duck", 1 }, "Ducking",
                    NormalisableRange<float> (0.0f, 1.0f, 0.001f), 0.0f,
                    AudioParameterFloatAttributes().withStringFromValueFunction (pct)));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "width", 1 }, "Width",
                    NormalisableRange<float> (0.0f, 2.0f, 0.001f), 1.0f,
                    AudioParameterFloatAttributes().withStringFromValueFunction ([] (float v, int) { return String (roundToInt (v * 100.0f)) + " %"; })));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "mix", 1 }, "Mix",
                    NormalisableRange<float> (0.0f, 1.0f, 0.001f), 0.35f,
                    AudioParameterFloatAttributes().withStringFromValueFunction (pct)));
    p.push_back (std::make_unique<AudioParameterFloat> (PID { "out", 1 }, "Output",
                    NormalisableRange<float> (-24.0f, 12.0f, 0.1f), 0.0f,
                    AudioParameterFloatAttributes().withStringFromValueFunction ([] (float v, int) { return String (v, 1) + " dB"; })));

    return { p.begin(), p.end() };
}

//==============================================================================
bool EchoForgeAudioProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    return layouts.getMainOutputChannelSet() == juce::AudioChannelSet::stereo()
        && layouts.getMainInputChannelSet()  == juce::AudioChannelSet::stereo();
}

void EchoForgeAudioProcessor::prepareToPlay (double sampleRate, int samplesPerBlock)
{
    sr = sampleRate;
    const int maxSamples = (int) (sr * kMaxDelaySeconds) + 8;
    delayL.prepare (maxSamples);
    delayR.prepare (maxSamples);

    apL1.prepare ((int) (sr * 0.0053));
    apL2.prepare ((int) (sr * 0.0079));
    apR1.prepare ((int) (sr * 0.0061));
    apR2.prepare ((int) (sr * 0.0089));

    juce::dsp::ProcessSpec spec { sr, (juce::uint32) samplesPerBlock, 2 };
    hp.prepare (spec);
    lp.prepare (spec);
    hp.setType (juce::dsp::StateVariableTPTFilterType::highpass);
    lp.setType (juce::dsp::StateVariableTPTFilterType::lowpass);
    hp.reset();
    lp.reset();

    const float t0L = get ("timeL") * 0.001f * (float) sr;
    const float t0R = get ("timeR") * 0.001f * (float) sr;
    timeLSm.reset (sr, 0.12);  timeLSm.setCurrentAndTargetValue (t0L);
    timeRSm.reset (sr, 0.12);  timeRSm.setCurrentAndTargetValue (t0R);
    fbSm.reset (sr, 0.03);     fbSm.setCurrentAndTargetValue (get ("fb"));
    mixSm.reset (sr, 0.03);    mixSm.setCurrentAndTargetValue (get ("mix"));
    outSm.reset (sr, 0.03);    outSm.setCurrentAndTargetValue (juce::Decibels::decibelsToGain (get ("out")));
    freezeSm.reset (sr, 0.05); freezeSm.setCurrentAndTargetValue (0.0f);

    lfoPhase = flutterPhase = 0.0f;
    env = 0.0f;
}

void EchoForgeAudioProcessor::processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&)
{
    juce::ScopedNoDenormals noDenormals;

    if (buffer.getNumChannels() < 2)
        return;

    const int numSamples = buffer.getNumSamples();
    float* L = buffer.getWritePointer (0);
    float* R = buffer.getWritePointer (1);

    // ---- host tempo
    double bpm = 120.0;
    if (auto* ph = getPlayHead())
        if (auto pos = ph->getPosition())
            if (auto b = pos->getBpm())
                bpm = *b;
    if (bpm < 20.0) bpm = 120.0;

    // ---- parameters
    const bool sync     = get ("sync") > 0.5f;
    const bool pingPong = get ("pingpong") > 0.5f;
    const bool freeze   = get ("freeze") > 0.5f;

    const int divL = juce::jlimit (0, kNumDivisions - 1, (int) get ("divL"));
    const int divR = juce::jlimit (0, kNumDivisions - 1, (int) get ("divR"));

    float msL = sync ? kDivisions[divL].beats * (float) (60000.0 / bpm) : get ("timeL");
    float msR = sync ? kDivisions[divR].beats * (float) (60000.0 / bpm) : get ("timeR");
    const float maxMs = (kMaxDelaySeconds - 0.5f) * 1000.0f;
    msL = juce::jlimit (1.0f, maxMs, msL);
    msR = juce::jlimit (1.0f, maxMs, msR);

    timeLSm.setTargetValue (msL * 0.001f * (float) sr);
    timeRSm.setTargetValue (msR * 0.001f * (float) sr);
    fbSm.setTargetValue (freeze ? 1.0f : get ("fb"));
    mixSm.setTargetValue (get ("mix"));
    outSm.setTargetValue (juce::Decibels::decibelsToGain (get ("out")));
    freezeSm.setTargetValue (freeze ? 1.0f : 0.0f);

    const float cross     = pingPong ? 1.0f : get ("cross");
    const float drive     = get ("drive");
    const float satGain   = 1.0f + drive * 8.0f;
    const float modRate   = get ("modRate");
    const float modDepth  = get ("modDepth") * 0.001f * (float) sr; // ms -> samples
    const float duck      = get ("duck");
    const float width     = get ("width");
    const float diffusion = get ("diffusion");

    hp.setCutoffFrequency (juce::jlimit (20.0f, 2000.0f, get ("lowcut")));
    lp.setCutoffFrequency (juce::jlimit (500.0f, (float) (sr * 0.45), get ("highcut")));

    const float apG = 0.7f * diffusion;
    apL1.g = apL2.g = apR1.g = apR2.g = apG;

    const float atk = std::exp (-1.0f / (0.002f * (float) sr));
    const float rel = std::exp (-1.0f / (0.20f * (float) sr));
    const float maxDelay = (float) delayL.size - 4.0f;

    for (int i = 0; i < numSamples; ++i)
    {
        const float inL = L[i], inR = R[i];

        const float tl = timeLSm.getNextValue();
        const float tr = timeRSm.getNextValue();
        const float fb = fbSm.getNextValue();
        const float mix = mixSm.getNextValue();
        const float outG = outSm.getNextValue();
        const float z = freezeSm.getNextValue(); // 0 = normal, 1 = frozen

        // ---- wow + flutter modulation
        lfoPhase     += modRate / (float) sr;            if (lfoPhase >= 1.0f)     lfoPhase -= 1.0f;
        flutterPhase += modRate * 7.3f / (float) sr;     if (flutterPhase >= 1.0f) flutterPhase -= 1.0f;
        const float twoPi = juce::MathConstants<float>::twoPi;
        const float modL = modDepth * (std::sin (twoPi * lfoPhase) + 0.15f * std::sin (twoPi * flutterPhase));
        const float modR = modDepth * (std::sin (twoPi * (lfoPhase + 0.25f)) + 0.15f * std::sin (twoPi * (flutterPhase + 0.4f)));

        const float wl = delayL.read (juce::jlimit (2.0f, maxDelay, tl + modL));
        const float wr = delayR.read (juce::jlimit (2.0f, maxDelay, tr + modR));

        // ---- input envelope (for ducking)
        const float lvl = juce::jmax (std::abs (inL), std::abs (inR));
        env = lvl > env ? atk * env + (1.0f - atk) * lvl
                        : rel * env + (1.0f - rel) * lvl;

        // ---- feedback path
        float fL = wl * (1.0f - cross) + wr * cross;
        float fR = wr * (1.0f - cross) + wl * cross;
        const float rawL = fL, rawR = fR;

        fL = hp.processSample (0, fL);  fR = hp.processSample (1, fR);
        fL = lp.processSample (0, fL);  fR = lp.processSample (1, fR);

        fL = std::tanh (fL * satGain) / satGain;         // tape-ish saturation (also keeps the loop bounded)
        fR = std::tanh (fR * satGain) / satGain;

        fL = apL2.process (apL1.process (fL));
        fR = apR2.process (apR1.process (fR));

        // freeze crossfades to the untouched loop signal
        fL = fL * (1.0f - z) + rawL * z;
        fR = fR * (1.0f - z) + rawR * z;

        // ---- input into delay lines
        float sL = inL, sR = inR;
        if (pingPong)
        {
            sL = 0.5f * (inL + inR);
            sR = 0.0f;
        }
        const float inGain = 1.0f - z;

        delayL.push (sL * inGain + fL * fb);
        delayR.push (sR * inGain + fR * fb);

        // ---- wet processing: ducking + width
        const float duckGain = 1.0f - duck * juce::jmin (1.0f, env * 3.0f);
        float oL = wl * duckGain, oR = wr * duckGain;
        const float mid = 0.5f * (oL + oR), side = 0.5f * (oL - oR) * width;
        oL = mid + side;
        oR = mid - side;

        // ---- equal-power mix
        const float dryG = std::cos (mix * juce::MathConstants<float>::halfPi);
        const float wetG = std::sin (mix * juce::MathConstants<float>::halfPi);

        L[i] = (inL * dryG + oL * wetG) * outG;
        R[i] = (inR * dryG + oR * wetG) * outG;
    }
}

//==============================================================================
juce::AudioProcessorEditor* EchoForgeAudioProcessor::createEditor()
{
    return new EchoForgeAudioProcessorEditor (*this);
}

void EchoForgeAudioProcessor::getStateInformation (juce::MemoryBlock& destData)
{
    if (auto xml = apvts.copyState().createXml())
        copyXmlToBinary (*xml, destData);
}

void EchoForgeAudioProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    if (auto xml = getXmlFromBinary (data, sizeInBytes))
        if (xml->hasTagName (apvts.state.getType()))
            apvts.replaceState (juce::ValueTree::fromXml (*xml));
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new EchoForgeAudioProcessor();
}
