#include "PluginEditor.h"

namespace
{
    const juce::Colour kBg      (0xff0b0d14);
    const juce::Colour kPanel   (0xff141826);
    const juce::Colour kAccent  (0xff22d3ee);
    const juce::Colour kAccent2 (0xffa78bfa);
    const juce::Colour kText    (0xffcbd5e1);
}

EchoForgeAudioProcessorEditor::EchoForgeAudioProcessorEditor (EchoForgeAudioProcessor& p)
    : AudioProcessorEditor (&p), proc (p)
{
    addKnob (timeL,    "timeL",    "TIME L");
    addKnob (timeR,    "timeR",    "TIME R");
    addKnob (fb,       "fb",       "FEEDBACK");
    addKnob (cross,    "cross",    "CROSS");
    addKnob (lowcut,   "lowcut",   "LOW CUT");
    addKnob (highcut,  "highcut",  "HIGH CUT");
    addKnob (drive,    "drive",    "DRIVE");
    addKnob (modRate,  "modRate",  "WOW RATE");
    addKnob (modDepth, "modDepth", "WOW DEPTH");
    addKnob (diffusion,"diffusion","DIFFUSION");
    addKnob (duck,     "duck",     "DUCKING");
    addKnob (width,    "width",    "WIDTH");
    addKnob (mix,      "mix",      "MIX");
    addKnob (out,      "out",      "OUTPUT");

    addCombo (divL, divLAtt, "divL");
    addCombo (divR, divRAtt, "divR");

    addToggle (sync,     syncAtt,     "sync",     "TEMPO SYNC");
    addToggle (pingpong, pingpongAtt, "pingpong", "PING-PONG");
    addToggle (freeze,   freezeAtt,   "freeze",   "FREEZE");

    sync.onClick = [this] { updateSyncVisibility(); };
    updateSyncVisibility();

    setSize (780, 560);
}

EchoForgeAudioProcessorEditor::~EchoForgeAudioProcessorEditor() = default;

void EchoForgeAudioProcessorEditor::addKnob (Knob& k, const juce::String& id, const juce::String& name)
{
    k.slider.setColour (juce::Slider::rotarySliderFillColourId, kAccent);
    k.slider.setColour (juce::Slider::rotarySliderOutlineColourId, juce::Colour (0xff2a3150));
    k.slider.setColour (juce::Slider::thumbColourId, kAccent2);
    k.slider.setColour (juce::Slider::textBoxTextColourId, kText);
    k.slider.setColour (juce::Slider::textBoxOutlineColourId, juce::Colours::transparentBlack);
    k.slider.setTextBoxStyle (juce::Slider::TextBoxBelow, false, 80, 18);
    addAndMakeVisible (k.slider);

    k.label.setText (name, juce::dontSendNotification);
    k.label.setJustificationType (juce::Justification::centred);
    k.label.setColour (juce::Label::textColourId, kText.withAlpha (0.7f));
    k.label.setFont (juce::FontOptions (11.0f, juce::Font::bold));
    addAndMakeVisible (k.label);

    k.att = std::make_unique<SliderAtt> (proc.apvts, id, k.slider);
}

void EchoForgeAudioProcessorEditor::addToggle (juce::ToggleButton& b, std::unique_ptr<ButtonAtt>& att,
                                               const juce::String& id, const juce::String& text)
{
    b.setButtonText (text);
    b.setColour (juce::ToggleButton::textColourId, kText);
    b.setColour (juce::ToggleButton::tickColourId, kAccent);
    addAndMakeVisible (b);
    att = std::make_unique<ButtonAtt> (proc.apvts, id, b);
}

void EchoForgeAudioProcessorEditor::addCombo (juce::ComboBox& c, std::unique_ptr<ComboAtt>& att, const juce::String& id)
{
    addAndMakeVisible (c);
    // item list must exist before attaching
    if (auto* param = dynamic_cast<juce::AudioParameterChoice*> (proc.apvts.getParameter (id)))
        c.addItemList (param->choices, 1);
    att = std::make_unique<ComboAtt> (proc.apvts, id, c);
}

void EchoForgeAudioProcessorEditor::updateSyncVisibility()
{
    const bool s = sync.getToggleState();
    divL.setVisible (s);
    divR.setVisible (s);
    timeL.slider.setVisible (! s);
    timeR.slider.setVisible (! s);
}

void EchoForgeAudioProcessorEditor::paint (juce::Graphics& g)
{
    g.fillAll (kBg);

    g.setColour (kAccent);
    g.setFont (juce::FontOptions (26.0f, juce::Font::bold));
    g.drawText ("ECHOFORGE", 24, 12, 300, 34, juce::Justification::centredLeft);
    g.setColour (kText.withAlpha (0.5f));
    g.setFont (juce::FontOptions (12.0f));
    g.drawText ("MULTI-TAP FEATURE DELAY", 26, 40, 300, 16, juce::Justification::centredLeft);

    auto panel = [&] (juce::Rectangle<int> r, const juce::String& title)
    {
        g.setColour (kPanel);
        g.fillRoundedRectangle (r.toFloat(), 10.0f);
        g.setColour (kAccent2.withAlpha (0.8f));
        g.setFont (juce::FontOptions (11.0f, juce::Font::bold));
        g.drawText (title, r.getX() + 14, r.getY() + 6, 200, 16, juce::Justification::centredLeft);
    };

    panel ({ 16, 66, 748, 150 }, "TIME");
    panel ({ 16, 224, 748, 150 }, "FEEDBACK LOOP");
    panel ({ 16, 382, 748, 164 }, "CHARACTER & OUTPUT");
}

void EchoForgeAudioProcessorEditor::resized()
{
    auto placeKnob = [] (Knob& k, juce::Rectangle<int> r)
    {
        k.label.setBounds (r.removeFromTop (14));
        k.slider.setBounds (r);
    };

    // Row 1: time
    {
        auto r = juce::Rectangle<int> (16, 90, 748, 120).reduced (10, 0);
        auto left = r.removeFromLeft (150);
        sync.setBounds (left.removeFromTop (30));
        pingpong.setBounds (left.removeFromTop (30));
        freeze.setBounds (left.removeFromTop (30));

        auto colW = (r.getWidth()) / 2;
        auto cL = r.removeFromLeft (colW).reduced (30, 0);
        auto cR = r.reduced (30, 0);

        placeKnob (timeL, cL);
        placeKnob (timeR, cR);

        // combos occupy the same slot when sync is on
        auto comboBox = [] (juce::Rectangle<int> c) { return c.withSizeKeepingCentre (c.getWidth(), 28); };
        divL.setBounds (comboBox (cL));
        divR.setBounds (comboBox (cR));
    }

    auto row = [&] (std::initializer_list<Knob*> knobs, int y, int h)
    {
        const int n = (int) knobs.size();
        auto area = juce::Rectangle<int> (16, y, 748, h).reduced (10, 0);
        const int w = area.getWidth() / n;
        for (auto* k : knobs)
            placeKnob (*k, area.removeFromLeft (w).reduced (8, 0));
    };

    row ({ &fb, &cross, &lowcut, &highcut, &drive }, 246, 124);
    row ({ &modRate, &modDepth, &diffusion, &duck, &width, &mix, &out }, 404, 138);
}
