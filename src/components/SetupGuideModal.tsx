import { X, Smartphone, Mic, Globe, ShieldCheck } from 'lucide-react';
import type { LanguageCode } from '../types/assistant';

interface SetupGuideModalProps {
  isOpen: boolean;
  language: LanguageCode;
  onClose: () => void;
}

export function SetupGuideModal({
  isOpen,
  language,
  onClose,
}: SetupGuideModalProps) {
  if (!isOpen) return null;

  const isHindi = language === 'hi-IN';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-guide-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-cyan-500/30 bg-[#0B1221] p-5 sm:p-6 text-slate-100 shadow-2xl max-h-[88vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 border-b border-cyan-500/15 pb-4">
          <h2
            id="setup-guide-title"
            className="font-display text-lg sm:text-xl font-semibold text-cyan-200"
          >
            {isHindi
              ? 'J.A.R.V.I.S. सेटअप और मोबाइल गाइड'
              : 'J.A.R.V.I.S. Setup & Mobile Guide'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isHindi ? 'बंद करें' : 'Close'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-cyan-500/20 text-slate-300 hover:bg-cyan-500/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm text-slate-300 leading-relaxed">
          <div className="rounded-xl border border-cyan-500/20 bg-[#0F1B33]/70 p-4">
            <div className="flex items-center gap-2 font-semibold text-sky-100">
              <Smartphone className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <span>
                {isHindi
                  ? '1. Android मोबाइल Chrome उपयोग'
                  : '1. Android Mobile Chrome Setup'}
              </span>
            </div>
            <p className="mt-1.5 text-slate-300">
              {isHindi
                ? 'सर्वश्रेष्ठ हिंदी वॉइस रिकग्निशन और स्पीच आउटपुट के लिए Android पर Google Chrome में HTTPS लिंक खोलें। पहली बार माइक दबाने पर Chrome आपसे अनुमति मांगेगा—Allow चुनें।'
                : 'Open the app over HTTPS in Google Chrome on Android for native Web Speech recognition and Hindi/English speech synthesis. Tap Allow when prompted for microphone access.'}
            </p>
          </div>

          <div className="rounded-xl border border-cyan-500/20 bg-[#0F1B33]/70 p-4">
            <div className="flex items-center gap-2 font-semibold text-sky-100">
              <Mic className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <span>
                {isHindi
                  ? '2. हैंड्स-फ़्री "Start JARVIS" वेक वर्ड मोड'
                  : '2. Hands-Free "Start JARVIS" Mode'}
              </span>
            </div>
            <p className="mt-1.5 text-slate-300">
              {isHindi
                ? '"Start JARVIS" एक बार दबाकर माइक अनुमति दें। जब तक यह पेज स्क्रीन पर खुला और सक्रिय रहेगा, JARVIS STANDBY में रहकर "Hey JARVIS" या "हे जार्विस" सुनेगा, अपने आप LISTENING → THINKING → SPEAKING चक्र चलाएगा और फिर से STANDBY पर लौट आएगा। बंद करने के लिए "Stop JARVIS" दबाएं। ब्राउज़र बैकग्राउंड या लॉक स्क्रीन पर नहीं सुन सकते।'
                : 'Tap "Start JARVIS" once to grant microphone permission. While this page stays open and active on screen, JARVIS stays in STANDBY listening for "Hey JARVIS" or "हे जार्विस", automatically captures your command (LISTENING → THINKING → SPEAKING), and returns to STANDBY. Tap "Stop JARVIS" anytime to turn it off. Browsers do not support background or locked-screen listening.'}
            </p>
          </div>

          <div className="rounded-xl border border-cyan-500/20 bg-[#0F1B33]/70 p-4">
            <div className="flex items-center gap-2 font-semibold text-sky-100">
              <Mic className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <span>
                {isHindi
                  ? '3. यदि माइक अनुमति अस्वीकृत हो जाए'
                  : '3. Fixing Microphone Permissions'}
              </span>
            </div>
            <p className="mt-1.5 text-slate-300">
              {isHindi
                ? 'Chrome के पता बार (URL बार) के बाईं ओर लॉक/सेटिंग आइकन पर टैप करें → Permissions → Microphone को Allow करें और पेज रीलोड करें। आप हमेशा नीचे दिए गए टेक्स्ट चैट बॉक्स से भी बात कर सकते हैं।'
                : 'Tap the tune/lock icon left of the Chrome address bar → Permissions → Set Microphone to Allow and reload. Text chat below always works as an instant fallback.'}
            </p>
          </div>

          <div className="rounded-xl border border-cyan-500/20 bg-[#0F1B33]/70 p-4">
            <div className="flex items-center gap-2 font-semibold text-sky-100">
              <Globe className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <span>
                {isHindi
                  ? '4. हिंदी (hi-IN) और अंग्रेज़ी (en-US) भाषा'
                  : '4. Hindi (hi-IN) & English (en-US)'}
              </span>
            </div>
            <p className="mt-1.5 text-slate-300">
              {isHindi
                ? 'ऊपर दिए गए भाषा स्विच से कभी भी हिन्दी या English चुनें। यदि Android पर हिंदी आवाज़ सुनाई न दे, तो फोन Settings → Text-to-Speech → Speech Recognition & Synthesis from Google में Hindi (India) डेटा डाउनलोड करें।'
                : 'Switch between हिन्दी and English anytime from the top bar. On Android, ensure Google Speech Services has Hindi (India) voice data installed under System Text-to-Speech settings.'}
            </p>
          </div>

          <div className="rounded-xl border border-cyan-500/20 bg-[#0F1B33]/70 p-4">
            <div className="flex items-center gap-2 font-semibold text-sky-100">
              <ShieldCheck className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <span>
                {isHindi
                  ? '5. लाइव GPS ट्रैकिंग, Android सीमाएँ व गोपनीयता'
                  : '5. Live GPS Tracking, Android Rules & Privacy'}
              </span>
            </div>
            <p className="mt-1.5 text-slate-300">
              {isHindi
                ? 'लाइव GPS ट्रैकिंग केवल "Start Live Tracking" दबाने या स्पष्ट कमांड पर शुरू होती है, और इसे केवल सुरक्षित HTTPS टॉप-लेवल Chrome टैब में चलाना चाहिए (एम्बेडेड iframe अनुमति ब्लॉक कर सकते हैं)। ब्राउज़र पेज बैकग्राउंड करने या स्क्रीन लॉक होने पर ट्रैकिंग रुक सकती है। विश्वसनीय बैकग्राउंड ट्रैकिंग के लिए Foreground Service, ACCESS_FINE_LOCATION और ACCESS_BACKGROUND_LOCATION अनुमतियों वाला नेटिव Android ऐप आवश्यक है। GPS निर्देशांक Gemini AI को कभी नहीं भेजे जाते।'
                : 'Live GPS tracking starts only when you explicitly tap Start Live Tracking or issue a tracking command, and requires a secure HTTPS top-level Chrome tab (embedded iframes may block Geolocation). Browser tracking may pause when backgrounded or when the screen locks; reliable background tracking requires a native Android app with a Foreground Service plus ACCESS_FINE_LOCATION and ACCESS_BACKGROUND_LOCATION permissions. GPS coordinates are never sent to Gemini AI or stored as location history.'}
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl bg-cyan-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            {isHindi ? 'समझ गया' : 'Got It'}
          </button>
        </div>
      </div>
    </div>
  );
}
