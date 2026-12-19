#pragma once

#include "PluginProcessor.h"
#include <juce_audio_utils/juce_audio_utils.h>

class EchoForgeAudioProcessorEditor : public juce::AudioProcessorEditor
{
public:
    explicit EchoForgeAudioProcessorEditor (EchoForgeAudioProcessor&);
    ~EchoForgeAudioProcessorEditor() override;

    void paint (juce::Graphics&) override;
    void resized() override;

private:
    using SliderAtt = juce::AudioProcessorValueTreeState::SliderAttachment;
    using ButtonAtt = juce::AudioProcessorValueTreeState::ButtonAttachment;
    using ComboAtt  = juce::AudioProcessorValueTreeState::ComboBoxAttachment;

    struct Knob
    {
        juce::Slider slider { juce::Slider::RotaryHorizontalVerticalDrag, juce::Slider::TextBoxBelow };
        juce::Label label;
        std::unique_ptr<SliderAtt> att;
    };

    void addKnob (Knob& k, const juce::String& paramId, const juce::String& name);
    void addToggle (juce::ToggleButton& b, std::unique_ptr<ButtonAtt>& att, const juce::String& paramId, const juce::String& text);
    void addCombo (juce::ComboBox& c, std::unique_ptr<ComboAtt>& att, const juce::String& paramId);
    void updateSyncVisibility();

    EchoForgeAudioProcessor& proc;

    Knob timeL, timeR, fb, cross, lowcut, highcut, drive, modRate, modDepth, diffusion, duck, width, mix, out;

    juce::ComboBox divL, divR;
    juce::ToggleButton sync, pingpong, freeze;

    std::unique_ptr<ComboAtt> divLAtt, divRAtt;
    std::unique_ptr<ButtonAtt> syncAtt, pingpongAtt, freezeAtt;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (EchoForgeAudioProcessorEditor)
};
