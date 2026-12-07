import { type FormEvent, useRef, useState } from 'react';
import {
  Clock,
  CloudSun,
  Contact,
  ExternalLink,
  Layers,
  MessageCircle,
  Phone,
  Puzzle,
  X,
} from 'lucide-react';
import {
  getWhatsAppAppHref,
  INSTAGRAM_URL,
  WHATSAPP_WEB_URL,
} from '../skills/appLaunchSkills';
import { CORE_SKILLS, FUTURE_SKILL_SLOTS } from '../skills/registry';
import { GmailPanel } from './GmailPanel';
import type { LanguageCode } from '../types/assistant';
import {
  getContactPickerEnvironment,
  getContactPickerFallbackMessage,
  pickSingleContact,
} from '../utils/contactPicker';

interface SkillsDrawerProps {
  isOpen: boolean;
  gmailPanelOpen: boolean;
  onOpenGmail: () => void;
  onCloseGmail: () => void;
  language: LanguageCode;
  enabledSkillIds: Set<string>;
  onToggleSkill: (skillId: string) => void;
  onRunSkillCommand: (commandText: string, explicitSkillId?: string, params?: Record<string, string>) => void;
  onClose: () => void;
}

export function SkillsDrawer({
  isOpen,
  gmailPanelOpen,
  onOpenGmail,
  onCloseGmail,
  language,
  enabledSkillIds,
  onToggleSkill,
  onRunSkillCommand,
  onClose,
}: SkillsDrawerProps) {
  const [activeTab, setActiveTab] = useState<'active' | 'future'>('active');
  const [weatherCity, setWeatherCity] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [contactNotice, setContactNotice] = useState<string | null>(null);
  const [contactBlockedTopLevel, setContactBlockedTopLevel] = useState(false);
  const [isPickingContact, setIsPickingContact] = useState(false);
  const [pickedContactLabel, setPickedContactLabel] = useState<string | null>(null);
  const [showDeveloperSpec, setShowDeveloperSpec] = useState(false);
  const isPickingRef = useRef(false);

  if (!isOpen) return null;

  const isHindi = language === 'hi-IN';
  const whatsappAppHref = getWhatsAppAppHref();

  const handleWeatherCitySubmit = (e: FormEvent) => {
    e.preventDefault();
    const city = weatherCity.trim();
    if (!city) return;
    onRunSkillCommand(
      isHindi ? `${city} का मौसम` : `Weather in ${city}`,
      'weather',
      { city }
    );
    setWeatherCity('');
    onClose();
  };

  const handlePhoneLookupSubmit = (e: FormEvent) => {
    e.preventDefault();
    const phone = phoneInput.trim();
    if (!phone) return;
    onRunSkillCommand(
      isHindi ? `फ़ोन नंबर ${phone} जांचें` : `Check phone number ${phone}`,
      'phone-lookup',
      { phoneNumber: phone }
    );
    setPhoneInput('');
    onClose();
  };

  const handlePickContactWithPermission = async () => {
    if (isPickingRef.current) return;
    setContactNotice(null);
    setPickedContactLabel(null);
    setContactBlockedTopLevel(false);

    const env = getContactPickerEnvironment();
    if (!env.supported) {
      const reason = env.blockReason ?? 'unsupported_api';
      setContactBlockedTopLevel(reason === 'not_top_level');
      setContactNotice(getContactPickerFallbackMessage(reason, language));
      if (!phoneInput.trim()) {
        setPhoneInput('+91 ');
      }
      return;
    }

    isPickingRef.current = true;
    setIsPickingContact(true);
    try {
      const result = await pickSingleContact();
      if (!result.ok || !result.tel) {
        const reason = result.reason ?? 'unknown_error';
        setContactBlockedTopLevel(reason === 'not_top_level');
        setContactNotice(
          getContactPickerFallbackMessage(reason, language, result.name)
        );
        if (!phoneInput.trim()) {
          setPhoneInput('+91 ');
        }
        return;
      }

      setPickedContactLabel(
        result.name
          ? isHindi
            ? `चयनित संपर्क: ${result.name}`
            : `Selected contact: ${result.name}`
          : null
      );
      setPhoneInput(result.tel);
    } finally {
      isPickingRef.current = false;
      setIsPickingContact(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="skills-drawer-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="flex w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-2xl border border-cyan-500/30 bg-[#0B1221] text-slate-100 shadow-2xl max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-cyan-500/15 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Layers className="h-5 w-5 text-cyan-300 shrink-0" aria-hidden="true" />
            <h2
              id="skills-drawer-title"
              className="font-display text-lg sm:text-xl font-semibold text-cyan-200 truncate"
            >
              {isHindi
                ? 'J.A.R.V.I.S. स्किल्स और मॉड्यूल'
                : 'J.A.R.V.I.S. Skills & Modules'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isHindi ? 'बंद करें' : 'Close'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-cyan-500/20 text-slate-300 hover:bg-cyan-500/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Segmented Tabs: Active Skills vs Modular Future Features */}
        <div className="border-b border-cyan-500/15 px-5 py-3">
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-cyan-500/20 bg-[#060A13] p-1">
            <button
              type="button"
              onClick={() => setActiveTab('active')}
              aria-pressed={activeTab === 'active'}
              data-testid="tab-active-skills"
              className={`min-h-[40px] rounded-lg px-3 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'active'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {isHindi ? 'सक्रिय स्किल्स (5)' : 'Active Skills (5)'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('future')}
              aria-pressed={activeTab === 'future'}
              data-testid="tab-future-features"
              className={`min-h-[40px] rounded-lg px-3 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'future'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {isHindi ? 'भविष्य की सुविधाएँ (Modular)' : 'Future Features'}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="hud-scroll flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'active' ? (
            <>
              <div className="rounded-2xl border border-cyan-500/20 bg-[#0F1B33]/70 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-sky-100">Gmail</h3>
                    <p className="mt-1 text-xs text-slate-300">
                      {isHindi ? 'Google अकाउंट कनेक्ट करके ईमेल पढ़ें और पुष्टि के बाद भेजें।' : 'Connect Google to read emails and send after confirmation.'}
                    </p>
                  </div>
                  <button type="button" onClick={() => gmailPanelOpen ? onCloseGmail() : onOpenGmail()} className="min-h-[40px] rounded-xl bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950">
                    {gmailPanelOpen ? (isHindi ? 'बंद करें' : 'Close') : (isHindi ? 'Gmail खोलें' : 'Open Gmail')}
                  </button>
                </div>
                {gmailPanelOpen && <div className="mt-3"><GmailPanel language={language} /></div>}
              </div>

              {/* 1. Date & Time + 2. Weather Quick Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Date & Time */}
                <div className="flex flex-col justify-between rounded-2xl border border-cyan-500/20 bg-[#0F1B33]/70 p-4">
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-sky-100">
                      <Clock className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                      <span>{isHindi ? 'दिनांक और समय' : 'Date & Time'}</span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                      {isHindi
                        ? 'वॉइस: "अभी कितने बजे हैं?" या "आज की तारीख बताओ"'
                        : 'Voice: "What time is it?" or "What is today\'s date?"'}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="skill-btn-datetime"
                    onClick={() => {
                      onRunSkillCommand(
                        isHindi ? 'अभी कितने बजे हैं?' : 'What time is it?',
                        'date-time'
                      );
                      onClose();
                    }}
                    className="mt-3 min-h-[44px] w-full rounded-xl bg-cyan-500 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
                  >
                    {isHindi ? 'दिनांक व समय बताएं' : 'Get Date & Time'}
                  </button>
                </div>

                {/* Live Weather */}
                <div className="flex flex-col justify-between rounded-2xl border border-cyan-500/20 bg-[#0F1B33]/70 p-4">
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-sky-100">
                      <CloudSun className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                      <span>{isHindi ? 'लाइव मौसम (Weather)' : 'Live Weather'}</span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                      {isHindi
                        ? 'स्थानीय मौसम के लिए टैप करने पर ही लोकेशन अनुमति मांगी जाएगी।'
                        : 'Requests GPS permission only when tapped, or search any city below.'}
                    </p>
                  </div>
                  <div className="mt-3 space-y-2">
                    <button
                      type="button"
                      data-testid="skill-btn-weather-gps"
                      onClick={() => {
                        onRunSkillCommand(
                          isHindi ? 'मेरे स्थान का मौसम बताओ' : 'Weather at my current location',
                          'weather',
                          { useCurrentLocation: 'true' }
                        );
                        onClose();
                      }}
                      className="min-h-[44px] w-full rounded-xl bg-cyan-500 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
                    >
                      {isHindi ? 'मेरे स्थान का मौसम' : 'Use Current Location'}
                    </button>

                    <form onSubmit={handleWeatherCitySubmit} className="flex gap-1.5">
                      <label htmlFor="weather-city-input" className="sr-only">
                        {isHindi ? 'शहर का नाम' : 'City name'}
                      </label>
                      <input
                        id="weather-city-input"
                        type="text"
                        value={weatherCity}
                        onChange={(e) => setWeatherCity(e.target.value)}
                        placeholder={isHindi ? 'शहर (जैसे Ahmedabad)' : 'City (e.g. Ahmedabad)'}
                        className="min-h-[40px] flex-1 rounded-xl border border-cyan-500/25 bg-[#060A13] px-3 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!weatherCity.trim()}
                        className="min-h-[40px] rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-40"
                      >
                        {isHindi ? 'देखें' : 'Go'}
                      </button>
                    </form>
                  </div>
                </div>
              </div>

              {/* 3. Phone Number Identity Lookup */}
              <div className="rounded-2xl border border-cyan-500/20 bg-[#0F1B33]/70 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-sky-100">
                    <Phone className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                    <span>
                      {isHindi
                        ? 'फ़ोन नंबर पहचान व सत्यापन'
                        : 'Phone Number Identity Lookup'}
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                  {isHindi
                    ? 'नंबर सत्यापन, देश कोड और उपलब्ध सार्वजनिक बिज़नेस/स्पैम संकेत दिखाता है। निजी व्यक्तिगत पहचान या लोकेशन कभी उजागर नहीं होती।'
                    : 'Validates numbers, shows country code, line type, and public business/spam signals where configured. Never exposes private personal identity or location.'}
                </p>

                <form
                  onSubmit={handlePhoneLookupSubmit}
                  className="mt-3 flex flex-col sm:flex-row gap-2"
                >
                  <label htmlFor="phone-lookup-input" className="sr-only">
                    {isHindi ? 'फ़ोन नंबर' : 'Phone number'}
                  </label>
                  <input
                    id="phone-lookup-input"
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="+91 9876543210"
                    className="min-h-[44px] flex-1 rounded-xl border border-cyan-500/25 bg-[#060A13] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!phoneInput.trim()}
                    data-testid="skill-btn-phone-lookup"
                    className="min-h-[44px] rounded-xl bg-cyan-500 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40 whitespace-nowrap"
                  >
                    {isHindi ? 'नंबर जांचें' : 'Validate & Lookup'}
                  </button>
                </form>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isPickingContact}
                    onClick={() => void handlePickContactWithPermission()}
                    data-testid="skill-btn-pick-contact"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-[#060A13] px-3 py-1.5 text-xs font-medium text-cyan-200 hover:border-cyan-400/60 hover:bg-cyan-500/10 disabled:opacity-50 disabled:cursor-wait"
                  >
                    <Contact className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isHindi
                        ? 'संपर्क चुनें (Select Contact)'
                        : 'Select Contact'}
                    </span>
                  </button>
                  {pickedContactLabel && (
                    <span className="text-xs text-cyan-300">{pickedContactLabel}</span>
                  )}
                </div>

                {contactNotice && (
                  <div
                    role="status"
                    className="mt-2 rounded-lg border border-amber-400/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-100 space-y-2"
                  >
                    <p>{contactNotice}</p>
                    {contactBlockedTopLevel && typeof window !== 'undefined' && (
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1.5 font-semibold text-cyan-200 hover:bg-cyan-500/25"
                      >
                        <span>
                          {isHindi ? 'पूर्ण Chrome टैब में खोलें' : 'Open in Top-Level Tab'}
                        </span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* 4 & 7. Open Instagram & Open WhatsApp */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex flex-col justify-between rounded-2xl border border-cyan-500/20 bg-[#0F1B33]/70 p-4">
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-sky-100">
                      <ExternalLink className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                      <span>Instagram</span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-300">
                      {isHindi
                        ? 'वॉइस: "इंस्टाग्राम खोलो" · सीधे https://www.instagram.com/ खोलें'
                        : 'Voice: "Open Instagram" · Opens https://www.instagram.com/'}
                    </p>
                  </div>
                  <a
                    href={INSTAGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="skill-link-instagram"
                    className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
                  >
                    <span>{isHindi ? 'Instagram खोलें' : 'Open Instagram'}</span>
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  </a>
                </div>

                <div className="flex flex-col justify-between rounded-2xl border border-cyan-500/20 bg-[#0F1B33]/70 p-4">
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-sky-100">
                      <MessageCircle className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                      <span>WhatsApp</span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-300">
                      {isHindi
                        ? 'वॉइस: "व्हाट्सएप खोलो" · इंस्टॉल ऐप या WhatsApp वेब खोलें'
                        : 'Voice: "Open WhatsApp" · Open installed app or WhatsApp Web'}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-col gap-2">
                    <button
                      type="button"
                      data-testid="skill-btn-whatsapp-compose"
                      onClick={() => {
                        onRunSkillCommand(
                          isHindi
                            ? 'WhatsApp par message bhejna hai'
                            : 'Send a WhatsApp message'
                        );
                        onClose();
                      }}
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {isHindi ? 'WhatsApp मैसेज भेजें (वॉइस)' : 'Send WhatsApp Message'}
                      </span>
                    </button>
                    <a
                      href={whatsappAppHref}
                      data-testid="skill-link-whatsapp-app"
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/35 bg-[#060A13] px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/15 transition-colors"
                    >
                      <span>{isHindi ? 'इंस्टॉल WhatsApp ऐप खोलें' : 'Open Installed App'}</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                    <a
                      href={WHATSAPP_WEB_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="skill-link-whatsapp-web"
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/35 bg-[#060A13] px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/15 transition-colors"
                    >
                      <span>{isHindi ? 'WhatsApp वेब खोलें' : 'Open WhatsApp Web'}</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Voice Skill Toggles */}
              <div className="rounded-2xl border border-cyan-500/15 bg-[#060A13]/70 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {isHindi ? 'वॉइस स्किल रूटिंग नियंत्रण' : 'Voice Skill Routing'}
                </h3>
                <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CORE_SKILLS.map((skill) => {
                    const enabled = enabledSkillIds.has(skill.id);
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => onToggleSkill(skill.id)}
                        aria-pressed={enabled}
                        className={`flex min-h-[42px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          enabled
                            ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100'
                            : 'border-slate-800 bg-[#0B1221] text-slate-400'
                        }`}
                      >
                        <span className="font-medium truncate">{skill.title[language]}</span>
                        <span className="font-mono text-[11px] shrink-0">
                          {enabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            /* Tab 2: Modular Future Features Section */
            <div className="space-y-4" data-testid="future-features-section">
              <div className="rounded-2xl border border-cyan-500/20 bg-[#0F1B33]/65 p-4">
                <div className="flex items-center gap-2 font-semibold text-cyan-200">
                  <Puzzle className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                  <span>
                    {isHindi
                      ? 'मॉड्यूलर स्किल आर्किटेक्चर (Future Features)'
                      : 'Modular Skill Architecture (Future Features)'}
                  </span>
                </div>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {isHindi
                    ? 'प्रत्येक नई सुविधा स्वतंत्र JarvisSkill मॉड्यूल के रूप में src/skills/ में जोड़ी जा सकती है और बिना मुख्य HUD को बदले src/skills/registry.ts में पंजीकृत होती है।'
                    : 'Each capability plugs into src/skills/registry.ts as an independent JarvisSkill module, keeping core HUD, voice recognition, and Gemini fallback untouched.'}
                </p>
                <button
                  type="button"
                  onClick={() => setShowDeveloperSpec((prev) => !prev)}
                  className="mt-3 min-h-[38px] rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
                >
                  {showDeveloperSpec
                    ? isHindi
                      ? 'मॉड्यूल इंटरफ़ेस छुपाएं'
                      : 'Hide Module Interface'
                    : isHindi
                      ? 'नया स्किल इंटरफ़ेस देखें'
                      : 'Inspect Skill Module Interface'}
                </button>

                {showDeveloperSpec && (
                  <pre className="mt-3 overflow-x-auto rounded-xl border border-cyan-500/20 bg-[#060A13] p-3 font-mono text-[11px] text-cyan-200 leading-relaxed">
{`// src/skills/myNewSkill.ts
export const myNewSkill: JarvisSkill = {
  id: 'my-skill',
  category: 'utility',
  title: { 'hi-IN': '...', 'en-US': '...' },
  description: { 'hi-IN': '...', 'en-US': '...' },
  voiceExamples: { 'hi-IN': ['...'], 'en-US': ['...'] },
  match: (transcript, lang) => ({ matched: ... }),
  execute: async (ctx) => ({ skillTitle, displayText, spokenText }),
};
// Register independently in src/skills/registry.ts -> CORE_SKILLS`}
                  </pre>
                )}
              </div>

              <div className="space-y-3">
                {FUTURE_SKILL_SLOTS.map((slot) => (
                  <div
                    key={slot.id}
                    className="rounded-2xl border border-cyan-500/20 bg-[#0F1B33]/50 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-sm sm:text-base font-semibold text-sky-100">
                        {slot.title[language]}
                      </h3>
                      <span className="font-mono text-[11px] text-cyan-300/80">
                        {isHindi ? 'विस्तार योग्य स्लॉट' : 'Extensible Slot'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {slot.description[language]}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono">
                      <span>{slot.moduleFile}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {isHindi ? 'उदाहरण:' : 'Example:'} “{slot.plannedCommands[language][0]}”
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
