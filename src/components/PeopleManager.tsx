import { useEffect, useMemo, useState } from 'react';
import { Cake, ContactRound, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { LanguageCode } from '../types/assistant';

type Person = {
  id: string;
  name: string;
  phone: string;
  birthday: string;
  group: string;
  photo: string;
};

const STORAGE_KEY = 'jarvis_people_v1';

function loadPeople(): Person[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function resizePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('फोटो पढ़ी नहीं जा सकी।'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('फोटो खुल नहीं सकी।'));
      image.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 480 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) return reject(new Error('फोटो प्रोसेस नहीं हो सकी।'));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

interface PeopleManagerProps {
  isOpen: boolean;
  language: LanguageCode;
  onClose: () => void;
  onSpeak: (text: string, language: LanguageCode) => void;
}

export function PeopleManager({ isOpen, language, onClose, onSpeak }: PeopleManagerProps) {
  const hi = language === 'hi-IN';
  const [people, setPeople] = useState<Person[]>(loadPeople);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [birthday, setBirthday] = useState('');
  const [birthdayInput, setBirthdayInput] = useState('');
  const [group, setGroup] = useState('Family');
  const [photo, setPhoto] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(people));
    } catch {
      setError(hi ? 'स्टोरेज भर गया है। छोटी फोटो चुनें या कुछ रिकॉर्ड हटाएँ।' : 'Browser storage is full. Use a smaller photo or delete some records.');
    }
  }, [people, hi]);

  useEffect(() => {
    if (!isOpen) return;
    const checkBirthdays = () => {
      const today = new Date();
      const tomorrow = new Date(today);
      tomorrow.setDate(today.getDate() + 1);
      const keyFor = (date: Date) => `${date.getMonth() + 1}-${date.getDate()}`;
      const todayKey = keyFor(today);
      const tomorrowKey = keyFor(tomorrow);
      const todayMatches = people.filter(p => p.birthday && keyFor(new Date(`${p.birthday}T12:00:00`)) === todayKey);
      const tomorrowMatches = people.filter(p => p.birthday && keyFor(new Date(`${p.birthday}T12:00:00`)) === tomorrowKey);
      const dayKey = `${today.getFullYear()}-${todayKey}`;
      const sentKey = `jarvis_birthday_alert_${dayKey}`;
      if (todayMatches.length + tomorrowMatches.length && localStorage.getItem(sentKey) !== '1') {
        const parts = [
          ...todayMatches.map(p => hi ? `आज ${p.name} का जन्मदिन है।` : `${p.name}'s birthday is today.`),
          ...tomorrowMatches.map(p => hi ? `कल ${p.name} का जन्मदिन है।` : `${p.name}'s birthday is tomorrow.`),
        ];
        onSpeak(parts.join(' '), language);
        localStorage.setItem(sentKey, '1');
      }
    };
    checkBirthdays();
    const timer = window.setInterval(checkBirthdays, 60_000);
    return () => window.clearInterval(timer);
  }, [isOpen, people, hi, language, onSpeak]);

  const visiblePeople = useMemo(() => people.filter(p =>
    `${p.name} ${p.phone} ${p.group}`.toLowerCase().includes(query.toLowerCase())
  ), [people, query]);

  if (!isOpen) return null;

  const savePerson = () => {
    if (!name.trim()) {
      setError(hi ? 'व्यक्ति का नाम लिखें।' : "Enter the person's name.");
      return;
    }
    let birthdayISO = '';
    if (birthdayInput.trim()) {
      const rawBirthday = birthdayInput.trim();
      const digits = rawBirthday.replace(/\D/g, '');
      const match = rawBirthday.includes('/')
        ? rawBirthday.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
        : digits.length === 8
          ? [digits, digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)]
          : null;
      if (!match) {
        setError(hi ? 'जन्मदिन के 8 अंक लिखें, जैसे 15121980।' : 'Enter 8 birthday digits, e.g. 15121980.');
        return;
      }
      const day = Number(match[1]);
      const month = Number(match[2]);
      const year = Number(match[3]);
      const date = new Date(Date.UTC(year, month - 1, day));
      if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        setError(hi ? 'जन्मदिन की तारीख सही नहीं है।' : 'Please enter a valid birthday date.');
        return;
      }
      birthdayISO = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    const next: Person = {
      id: editingId || crypto.randomUUID(),
      name: name.trim(),
      phone: phone.trim(),
      birthday: birthdayISO,
      group,
      photo,
    };
    setPeople(prev => editingId ? prev.map(person => person.id === editingId ? next : person) : [next, ...prev]);
    setName('');
    setPhone('');
    setBirthday('');
    setBirthdayInput('');
    setGroup('Family');
    setPhoto('');
    setEditingId(null);
    setError('');
    onSpeak(hi ? `${next.name} का संपर्क ${editingId ? 'अपडेट' : 'सेव'} कर दिया गया है।` : `${next.name}'s contact has been ${editingId ? 'updated' : 'saved'}.`, language);
  };

  const startEdit = (person: Person) => {
    setEditingId(person.id);
    setName(person.name);
    setPhone(person.phone);
    setBirthdayInput(person.birthday ? `${person.birthday.slice(8, 10)}${person.birthday.slice(5, 7)}${person.birthday.slice(0, 4)}` : '');
    setGroup(person.group);
    setPhoto(person.photo);
    setError('');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setName('');
    setPhone('');
    setBirthdayInput('');
    setGroup('Family');
    setPhoto('');
    setError('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={hi ? 'परिवार और संपर्क' : 'People Manager'}>
      <section className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-cyan-400/35 bg-[#081321] shadow-2xl shadow-cyan-950/40">
        <header className="flex items-center justify-between border-b border-cyan-500/20 px-4 py-3">
          <div className="flex items-center gap-2 text-cyan-200"><ContactRound className="h-5 w-5"/><h2 className="font-semibold">{hi ? 'Family & People Manager' : 'Family & People Manager'}</h2></div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-300 hover:bg-white/10" aria-label="Close"><X className="h-5 w-5"/></button>
        </header>
        <div className="hud-scroll space-y-4 overflow-y-auto p-4">
          <div className="rounded-xl border border-cyan-500/20 bg-cyan-950/20 p-3 text-xs text-cyan-100">
            {hi ? 'यह शुरुआती संस्करण संपर्क इस ब्राउज़र/डिवाइस में सेव करता है। जन्मदिन की आवाज़ वाली याद दिलाने के लिए JARVIS वेबसाइट खुली रहनी चाहिए।' : 'This first version saves contacts in this browser on this device. Keep the JARVIS website open for birthday voice reminders.'}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-xs text-slate-300">{hi ? 'नाम *' : 'Name *'}<input value={name} onChange={e => setName(e.target.value)} placeholder={hi ? 'जैसे राहुल शर्मा' : 'e.g. Rahul Sharma'} className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white outline-none focus:border-cyan-400"/></label>
            <label className="text-xs text-slate-300">{hi ? 'मोबाइल नंबर' : 'Phone number'}<input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" placeholder="+91..." className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white outline-none focus:border-cyan-400"/></label>
            <label className="text-xs text-slate-300">{hi ? 'जन्मदिन (DDMMYYYY)' : 'Birthday (DDMMYYYY)'}<input type="text" inputMode="numeric" value={birthdayInput} onChange={e => setBirthdayInput(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="15121980" maxLength={8} className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white outline-none focus:border-cyan-400"/></label>
            <label className="text-xs text-slate-300">{hi ? 'ग्रुप' : 'Group'}<select value={group} onChange={e => setGroup(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white outline-none focus:border-cyan-400"><option value="Family">Family / परिवार</option><option value="Office">Office / ऑफिस</option><option value="Friends">Friends / दोस्त</option><option value="Relatives">Relatives / रिश्तेदार</option><option value="Other">Other / अन्य</option></select></label>
          </div>
          <label className="block text-xs text-slate-300">{hi ? 'फोटो (वैकल्पिक)' : 'Photo (optional)'}<input type="file" accept="image/*" onChange={async e => { const file = e.target.files?.[0]; if (file) { try { setPhoto(await resizePhoto(file)); setError(''); } catch (err) { setError(err instanceof Error ? err.message : 'Photo error'); } } }} className="mt-1 block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500/20 file:px-3 file:py-2 file:text-cyan-100"/></label>
          {photo && <img src={photo} alt="Selected contact" className="h-16 w-16 rounded-xl object-cover"/>}
          {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
          <div className="flex gap-2"><button type="button" onClick={savePerson} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 text-sm font-semibold text-slate-950 hover:bg-cyan-400"><Plus className="h-4 w-4"/>{editingId ? (hi ? 'बदलाव सेव करें' : 'Save changes') : (hi ? 'संपर्क सेव करें' : 'Save contact')}</button>{editingId && <button type="button" onClick={cancelEdit} className="min-h-11 rounded-xl border border-slate-600 px-4 text-sm text-slate-200">{hi ? 'रद्द करें' : 'Cancel'}</button>}</div>
          <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3"><Search className="h-4 w-4 text-slate-400"/><input value={query} onChange={e => setQuery(e.target.value)} placeholder={hi ? 'नाम या ग्रुप खोजें' : 'Search name or group'} className="min-h-10 flex-1 bg-transparent text-sm text-white outline-none"/></div>
          <div className="space-y-2">
            {visiblePeople.length === 0 && <p className="py-5 text-center text-sm text-slate-400">{hi ? 'अभी कोई संपर्क सेव नहीं है।' : 'No saved contacts yet.'}</p>}
            {visiblePeople.map(person => <article key={person.id} className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-900/70 p-3">
              {person.photo ? <img src={person.photo} alt="" className="h-12 w-12 rounded-full object-cover"/> : <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cyan-950 text-cyan-200"><ContactRound className="h-5 w-5"/></div>}
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-white">{person.name}</p><p className="text-xs text-slate-400">{person.group}{person.birthday ? ` · 🎂 ${person.birthday.slice(8, 10)}/${person.birthday.slice(5, 7)}/${person.birthday.slice(0, 4)}` : ''}</p>{person.phone && <p className="text-xs text-slate-400">{person.phone}</p>}</div>
              <button type="button" onClick={() => startEdit(person)} className="rounded-lg p-2 text-cyan-200 hover:bg-cyan-500/10" aria-label={hi ? 'संपर्क बदलें' : 'Edit contact'}><Pencil className="h-4 w-4"/></button><button type="button" onClick={() => setPeople(prev => prev.filter(p => p.id !== person.id))} className="rounded-lg p-2 text-rose-300 hover:bg-rose-500/10" aria-label={hi ? 'संपर्क हटाएँ' : 'Delete contact'}><Trash2 className="h-4 w-4"/></button>
            </article>)}
          </div>
          <p className="flex items-center gap-2 text-xs text-slate-500"><Cake className="h-4 w-4"/>{hi ? 'जन्मदिन रिमाइंडर: एक दिन पहले और जन्मदिन वाले दिन।' : 'Birthday reminders: one day before and on the birthday.'}</p>
        </div>
      </section>
    </div>
  );
}
