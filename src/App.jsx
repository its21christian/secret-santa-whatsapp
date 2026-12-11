import React, { useState, useEffect } from 'react';
import {
  Gift, Lock, Unlock, Sparkles, Copy, Check, Plus, Trash2,
  Users, ShieldCheck, ArrowLeft, RefreshCw, Share2,
  Eye, EyeOff, Edit3, AlertCircle, Clock, UserPlus, Play, FileText, Loader2
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import {
  getFirestore, doc, setDoc, getDoc, updateDoc, onSnapshot, runTransaction
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
  return code;
}

function generateSecretAssignments(participants, exclusions = []) {
  const names = participants.map((p) => p.name);
  const n = names.length;
  if (n < 3) return null;

  const isExcluded = (giver, receiver) => {
    if (giver === receiver) return true;
    return exclusions.some(
      (ex) =>
        (ex.personA === giver && ex.personB === receiver) ||
        (ex.personB === giver && ex.personA === receiver)
    );
  };

  for (let attempt = 0; attempt < 2000; attempt++) {
    const receivers = [...names];
    for (let i = receivers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [receivers[i], receivers[j]] = [receivers[j], receivers[i]];
    }
    let valid = true;
    for (let i = 0; i < n; i++) {
      if (isExcluded(names[i], receivers[i])) {
        valid = false;
        break;
      }
    }
    if (valid) {
      const map = {};
      for (let i = 0; i < n; i++) map[names[i]] = receivers[i];
      return map;
    }
  }
  return null;
}

function formatCountdown(ms) {
  if (ms <= 0) return { days: '00', hours: '00', mins: '00', secs: '00', isOver: true };
  const totalSecs = Math.floor(ms / 1000);
  const days = String(Math.floor(totalSecs / 86400)).padStart(2, '0');
  const hours = String(Math.floor((totalSecs % 86400) / 3600)).padStart(2, '0');
  const mins = String(Math.floor((totalSecs % 3600) / 60)).padStart(2, '0');
  const secs = String(totalSecs % 60).padStart(2, '0');
  return { days, hours, mins, secs, isOver: false };
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  const [view, setView] = useState('landing');
  const [roomCode, setRoomCode] = useState('');
  const [room, setRoom] = useState(null);
  const [loadingRoom, setLoadingRoom] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinCodeError, setJoinCodeError] = useState('');

  // Create Room Form
  const [groupName, setGroupName] = useState('');
  const [budget, setBudget] = useState('₹500');
  const [eventDate, setEventDate] = useState('Dec 25');
  const [groupDescription, setGroupDescription] = useState('');
  const [revealDateTime, setRevealDateTime] = useState(() => {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [showCreateAdminPass, setShowCreateAdminPass] = useState(false);
  const [createError, setCreateError] = useState('');
  const [creatingRoom, setCreatingRoom] = useState(false);

  // Join Group Modal
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerPass, setNewPlayerPass] = useState('');
  const [showNewPlayerPass, setShowNewPlayerPass] = useState(false);
  const [newPlayerDesc, setNewPlayerDesc] = useState('');
  const [newPlayerWishlist, setNewPlayerWishlist] = useState('');
  const [joinError, setJoinError] = useState('');
  const [joiningPlayer, setJoiningPlayer] = useState(false);

  // Unlock Modal
  const [selectedPerson, setSelectedPerson] = useState(null);
  const [passwordAttempt, setPasswordAttempt] = useState('');
  const [showAttemptPass, setShowAttemptPass] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [unlockedPerson, setUnlockedPerson] = useState(null);

  // Edit Profile / Wishlist
  const [editingWishlist, setEditingWishlist] = useState(false);
  const [descDraft, setDescDraft] = useState('');
  const [wishlistDraft, setWishlistDraft] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Host Controls
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [adminPassAttempt, setAdminPassAttempt] = useState('');
  const [showAdminAttemptPass, setShowAdminAttemptPass] = useState(false);
  const [adminAuthenticated, setAdminAuthenticated] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [confirmDeleteName, setConfirmDeleteName] = useState(null);
  const [exA, setExA] = useState('');
  const [exB, setExB] = useState('');
  const [exError, setExError] = useState('');
  const [adminActionLoading, setAdminActionLoading] = useState(false);

  // Toast
  const [copiedType, setCopiedType] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u) {
        setUser(u);
        setAuthReady(true);
      } else {
        signInAnonymously(auth).catch(() => setAuthReady(true));
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeFromUrl = params.get('room');
    if (codeFromUrl && codeFromUrl.trim().length >= 4) {
      const normalized = codeFromUrl.trim().toUpperCase();
      setRoomCode(normalized);
      setView('lobby');
    }
  }, []);

  useEffect(() => {
    if (!authReady || !roomCode || (view !== 'lobby' && view !== 'reveal')) return;
    setLoadingRoom(true);
    const roomRef = doc(db, 'rooms', roomCode);
    const unsub = onSnapshot(roomRef, (snap) => {
      setLoadingRoom(false);
      if (snap.exists()) {
        setRoom({ id: snap.id, ...snap.data() });
      } else {
        setRoom(null);
        setView('landing');
        setJoinCodeError(`Room "${roomCode}" was not found.`);
      }
    });
    return () => unsub();
  }, [authReady, roomCode, view]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Auto-trigger draw when countdown expires
  useEffect(() => {
    if (!authReady || !user || !room || room.isDrawn) return;
    if (now >= room.revealAt && (room.participants || []).length >= 3) {
      executeAtomicDraw(room.id);
    }
  }, [now, room, authReady, user]);

  const executeAtomicDraw = async (targetRoomId) => {
    const roomRef = doc(db, 'rooms', targetRoomId);
    try {
      await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(roomRef);
        if (!snap.exists()) return;
        const data = snap.data();
        if (data.isDrawn) return;
        const participants = data.participants || [];
        if (participants.length < 3) return;
        const assignments = generateSecretAssignments(participants, data.exclusions || []);
        if (assignments) {
          transaction.update(roomRef, {
            isDrawn: true,
            assignments,
            drawnAt: Date.now(),
          });
        }
      });
    } catch (err) {
      console.error('Atomic draw skipped:', err);
    }
  };

  const getShareableRoomUrl = (code) => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    return url.toString();
  };

  const handleOpenRoomByCode = async (e) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase();
    if (!cleaned) return setJoinCodeError('Enter a 6-character room code.');
    setJoinCodeError('');
    setLoadingRoom(true);
    try {
      const snap = await getDoc(doc(db, 'rooms', cleaned));
      if (!snap.exists()) {
        setJoinCodeError(`Room "${cleaned}" not found.`);
        setLoadingRoom(false);
        return;
      }
      const url = new URL(window.location.href);
      url.searchParams.set('room', cleaned);
      window.history.replaceState({}, '', url.toString());
      setRoomCode(cleaned);
      setView('lobby');
    } catch {
      setJoinCodeError('Could not check room code. Try again.');
      setLoadingRoom(false);
    }
  };

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    if (!groupName.trim()) return setCreateError('Please enter a group name.');
    if (!adminPasswordInput.trim() || adminPasswordInput.trim().length < 3) {
      return setCreateError('Create a Host Password (at least 3 characters).');
    }
    const parsedRevealTime = new Date(revealDateTime).getTime();
    if (isNaN(parsedRevealTime)) {
      return setCreateError('Please select a valid draw & reveal date and time.');
    }

    setCreateError('');
    setCreatingRoom(true);
    try {
      const newCode = generateRoomCode();
      const newRoomData = {
        groupName: groupName.trim(),
        budget: budget.trim() || 'No limit',
        eventDate: eventDate.trim() || 'TBA',
        groupDescription: groupDescription.trim(),
        revealAt: parsedRevealTime,
        adminPassword: adminPasswordInput.trim(),
        exclusions: [],
        participants: [],
        isDrawn: false,
        assignments: {},
        createdAt: Date.now(),
      };
      await setDoc(doc(db, 'rooms', newCode), newRoomData);
      const url = new URL(window.location.href);
      url.searchParams.set('room', newCode);
      window.history.replaceState({}, '', url.toString());
      setRoomCode(newCode);
      setView('lobby');
      showToast('Room created! Share the WhatsApp link.');
    } catch {
      setCreateError('Failed to create room. Check your Firebase setup.');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleJoinGroupSubmit = async (e) => {
    e.preventDefault();
    if (!room) return;
    const trimmedName = newPlayerName.trim();
    if (!trimmedName) return setJoinError('Please enter your name.');
    if (trimmedName.length > 28) return setJoinError('Keep your name under 28 characters.');
    if (!newPlayerPass.trim() || newPlayerPass.trim().length < 3) {
      return setJoinError('Create a secret password (at least 3 characters).');
    }

    setJoinError('');
    setJoiningPlayer(true);
    const roomRef = doc(db, 'rooms', room.id);
    try {
      await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(roomRef);
        if (!snap.exists()) throw new Error('Room does not exist.');
        const data = snap.data();
        if (data.isDrawn) throw new Error('The Secret Santa draw has already happened!');
        const existing = data.participants || [];
        if (existing.some((p) => p.name.toLowerCase() === trimmedName.toLowerCase())) {
          throw new Error('That name is already taken! Add your last initial.');
        }
        const updatedParticipants = [
          ...existing,
          {
            name: trimmedName,
            password: newPlayerPass.trim(),
            description: newPlayerDesc.trim(),
            wishlist: newPlayerWishlist.trim(),
            joinedAt: Date.now(),
          },
        ];
        transaction.update(roomRef, { participants: updatedParticipants });
      });

      setShowJoinModal(false);
      setNewPlayerName('');
      setNewPlayerPass('');
      setNewPlayerDesc('');
      setNewPlayerWishlist('');
      showToast(`Welcome ${trimmedName}! You're in the draw.`);
    } catch (err) {
      setJoinError(err.message || 'Could not join group.');
    } finally {
      setJoiningPlayer(false);
    }
  };

  const handlePersonCardClick = (person) => {
    setSelectedPerson(person);
    setPasswordAttempt('');
    setShowAttemptPass(false);
    setPasswordError('');
  };

  const handleVerifyParticipantPassword = (e) => {
    e.preventDefault();
    if (!selectedPerson) return;
    if (passwordAttempt.trim() !== selectedPerson.password) {
      return setPasswordError('Incorrect password. Try again or ask the host to reset it.');
    }
    setUnlockedPerson(selectedPerson.name);
    setDescDraft(selectedPerson.description || '');
    setWishlistDraft(selectedPerson.wishlist || '');
    setEditingWishlist(false);
    setSelectedPerson(null);
    setView('reveal');
  };

  const handleSaveProfileUpdate = async () => {
    if (!room || !unlockedPerson) return;
    setSavingProfile(true);
    try {
      const updatedParticipants = (room.participants || []).map((p) =>
        p.name === unlockedPerson
          ? { ...p, description: descDraft.trim(), wishlist: wishlistDraft.trim() }
          : p
      );
      await updateDoc(doc(db, 'rooms', room.id), { participants: updatedParticipants });
      setEditingWishlist(false);
      showToast('Profile & wishlist saved!');
    } catch {
      showToast('Failed to save changes.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleTriggerDrawNow = async () => {
    if (!room) return;
    const participants = room.participants || [];
    if (participants.length < 3) {
      return setAdminError('Need at least 3 participants in the group before drawing.');
    }
    setAdminActionLoading(true);
    setAdminError('');
    try {
      const assignments = generateSecretAssignments(participants, room.exclusions || []);
      if (!assignments) {
        setAdminError('Cannot generate valid pairs with current exclusions. Remove an exclusion.');
      } else {
        await updateDoc(doc(db, 'rooms', room.id), {
          revealAt: Date.now(),
          isDrawn: true,
          assignments,
          drawnAt: Date.now(),
        });
        showToast('Secret draw completed! Everyone can now unlock their match.');
      }
    } catch {
      setAdminError('Failed to run draw.');
    } finally {
      setAdminActionLoading(false);
    }
  };

  const handleDeleteParticipant = async (personName) => {
    if (!room) return;
    const currentParticipants = room.participants || [];
    if (room.isDrawn && currentParticipants.length <= 3) {
      setAdminError('Cannot remove: at least 3 participants are required after the draw.');
      setConfirmDeleteName(null);
      return;
    }

    setAdminActionLoading(true);
    setAdminError('');
    try {
      const updatedParticipants = currentParticipants.filter((p) => p.name !== personName);
      const updatedExclusions = (room.exclusions || []).filter(
        (ex) => ex.personA !== personName && ex.personB !== personName
      );
      let updatedAssignments = room.assignments || {};

      if (room.isDrawn) {
        const newAssignments = generateSecretAssignments(updatedParticipants, updatedExclusions);
        if (!newAssignments) {
          setAdminError('Cannot re-shuffle remaining players with current exclusions.');
          setAdminActionLoading(false);
          setConfirmDeleteName(null);
          return;
        }
        updatedAssignments = newAssignments;
      }

      await updateDoc(doc(db, 'rooms', room.id), {
        participants: updatedParticipants,
        exclusions: updatedExclusions,
        assignments: updatedAssignments,
      });

      if (unlockedPerson === personName) {
        setUnlockedPerson(null);
        setView('lobby');
      }
      setConfirmDeleteName(null);
      showToast(`Removed ${personName}${room.isDrawn ? ' & re-shuffled' : ''}.`);
    } catch {
      setAdminError('Failed to remove participant.');
    } finally {
      setAdminActionLoading(false);
    }
  };

  const handleResetParticipantPassword = async (personName) => {
    if (!room) return;
    const tempPass = 'santa123';
    setAdminActionLoading(true);
    try {
      const updatedParticipants = (room.participants || []).map((p) =>
        p.name === personName ? { ...p, password: tempPass } : p
      );
      await updateDoc(doc(db, 'rooms', room.id), { participants: updatedParticipants });
      showToast(`Reset ${personName}'s password to "${tempPass}"`);
    } catch {
      setAdminError('Could not reset password.');
    } finally {
      setAdminActionLoading(false);
    }
  };

  const handleAddExclusionInAdmin = async () => {
    if (!room || !exA || !exB) return;
    if (exA === exB) return setExError('Pick two different people.');
    const currentEx = room.exclusions || [];
    const exists = currentEx.some(
      (ex) =>
        (ex.personA === exA && ex.personB === exB) ||
        (ex.personB === exA && ex.personA === exB)
    );
    if (exists) return setExError('This exclusion rule already exists.');

    setAdminActionLoading(true);
    setExError('');
    try {
      const nextExclusions = [...currentEx, { personA: exA, personB: exB }];
      let nextAssignments = room.assignments || {};
      if (room.isDrawn) {
        const reshuffled = generateSecretAssignments(room.participants || [], nextExclusions);
        if (!reshuffled) {
          setExError('Impossible rule combination for this group size.');
          setAdminActionLoading(false);
          return;
        }
        nextAssignments = reshuffled;
      }
      await updateDoc(doc(db, 'rooms', room.id), {
        exclusions: nextExclusions,
        assignments: nextAssignments,
      });
      setExA('');
      setExB('');
      showToast('Exclusion rule added.');
    } catch {
      setExError('Failed to save exclusion rule.');
    } finally {
      setAdminActionLoading(false);
    }
  };

  const copyInviteMessage = (viaWhatsApp = false) => {
    if (!room) return;
    const shareUrl = getShareableRoomUrl(room.id);
    const revealDateStr = new Date(room.revealAt).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const text = `🎅 *${room.groupName} — Secret Santa!* 🎄\n\n💰 Budget: ${room.budget}\n📅 Gift Exchange: ${room.eventDate}\n⏰ Secret Draw Reveal: ${revealDateStr}\n\nTap the link below, add your name & secret password, and drop your wishlist hints before the timer runs out!\n👉 ${shareUrl}\n🔑 Room Code: *${room.id}*`;

    if (viaWhatsApp) {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    } else {
      navigator.clipboard?.writeText(text);
      setCopiedType('invite');
      showToast('WhatsApp invite message copied!');
      setTimeout(() => setCopiedType(''), 2500);
    }
  };

  const participantsList = room?.participants || [];
  const timeLeft = room ? formatCountdown(room.revealAt - now) : null;
  const isRevealed = room ? room.isDrawn || now >= room.revealAt : false;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
        <Loader2 className="w-8 h-8 text-rose-500 animate-spin mb-3" />
        <p className="text-sm text-slate-400">Connecting to Secret Santa...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-rose-500 selection:text-white pb-12">
      {toastMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-full shadow-xl flex items-center gap-2 text-sm font-medium border border-emerald-400/30">
          <Check className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Top Header */}
      <header className="border-b border-slate-800/80 bg-slate-900/70 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-lg mx-auto px-4 py-3.5 flex items-center justify-between">
          <button
            onClick={() => {
              const url = new URL(window.location.href);
              url.searchParams.delete('room');
              window.history.replaceState({}, '', url.toString());
              setRoomCode('');
              setRoom(null);
              setView('landing');
              setUnlockedPerson(null);
            }}
            className="flex items-center gap-2.5 text-left group"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 to-red-700 flex items-center justify-center shadow-lg shadow-rose-950/50">
              <Gift className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="font-bold text-base tracking-tight text-white leading-none">
                Secret Santa
              </h1>
              <span className="text-[11px] text-emerald-400 font-medium">
                Single-Link Group Edition
              </span>
            </div>
          </button>

          {room && (view === 'lobby' || view === 'reveal') && (
            <button
              onClick={() => {
                setShowAdminModal(true);
                setAdminAuthenticated(false);
                setAdminPassAttempt('');
                setShowAdminAttemptPass(false);
                setAdminError('');
                setConfirmDeleteName(null);
              }}
              className="flex items-center gap-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg border border-slate-700 transition"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
              Host
            </button>
          )}
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-6">
        {/* LANDING VIEW */}
        {view === 'landing' && (
          <div className="space-y-6">
            <div className="bg-gradient-to-b from-slate-900 to-slate-900/60 border border-slate-800 rounded-3xl p-6 text-center shadow-xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-semibold mb-4">
                <Sparkles className="w-3.5 h-3.5" />
                Zero Sign-Ups • Instant WhatsApp Link
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mb-3">
                Drop one link in WhatsApp. Keep every Santa a secret.
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed mb-6">
                Create a room with a countdown timer and share the link. Friends add themselves with their own secret password—matches reveal automatically when the timer hits zero.
              </p>

              <button
                onClick={() => setView('create')}
                className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-bold text-sm shadow-lg shadow-rose-950/60 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create Secret Santa Room
              </button>
            </div>

            {/* Join via 6-Character Room Code */}
            <form
              onSubmit={handleOpenRoomByCode}
              className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Have a Room Code?
                </span>
                <span className="text-[11px] text-slate-500">From your WhatsApp invite</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="e.g. XMAS26"
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase tracking-widest text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                />
                <button
                  type="submit"
                  disabled={loadingRoom}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition cursor-pointer disabled:opacity-50"
                >
                  {loadingRoom ? 'Opening...' : 'Open Room'}
                </button>
              </div>
              {joinCodeError && (
                <p className="text-xs text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {joinCodeError}
                </p>
              )}
            </form>
          </div>
        )}

        {/* CREATE ROOM VIEW */}
        {view === 'create' && (
          <form onSubmit={handleCreateRoom} className="space-y-5">
            <button
              type="button"
              onClick={() => setView('landing')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>

            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
              <div>
                <h2 className="text-xl font-bold text-white">Create Group Room</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Everyone joins on their own phone via your WhatsApp link.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Group / Event Name
                </label>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="e.g., College Squad Secret Santa 🎄"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Gift Budget
                  </label>
                  <input
                    type="text"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    placeholder="e.g., ₹500"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Gift Exchange Date
                  </label>
                  <input
                    type="text"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    placeholder="e.g., Dec 25"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Group Description & Rules (Optional)
                </label>
                <textarea
                  rows={2}
                  value={groupDescription}
                  onChange={(e) => setGroupDescription(e.target.value)}
                  placeholder="e.g., No gift cards! Wrap your gift and drop it under the tree by 7 PM."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="bg-slate-950/90 border border-amber-500/30 rounded-2xl p-3.5 space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                  <Clock className="w-3.5 h-3.5" />
                  Draw & Secret Reveal Time
                </label>
                <input
                  type="datetime-local"
                  value={revealDateTime}
                  onChange={(e) => setRevealDateTime(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                />
                <p className="text-[11px] text-slate-400">
                  Names stay hidden until this exact time hits. (You can also reveal early from Host controls.)
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Your Host Password (Custom)
                </label>
                <div className="relative">
                  <input
                    type={showCreateAdminPass ? 'text' : 'password'}
                    value={adminPasswordInput}
                    onChange={(e) => setAdminPasswordInput(e.target.value)}
                    placeholder="Choose any password to manage room"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreateAdminPass(!showCreateAdminPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showCreateAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {createError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={creatingRoom}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm shadow-lg shadow-emerald-950/50 transition cursor-pointer disabled:opacity-50"
              >
                {creatingRoom ? 'Creating Room...' : 'Create Room & Get WhatsApp Link'}
              </button>
            </div>
          </form>
        )}

        {/* LOBBY VIEW */}
        {view === 'lobby' && room && (
          <div className="space-y-5">
            {/* Room Info & WhatsApp Share Banner */}
            <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-rose-950/40 border border-slate-800 rounded-3xl p-5 shadow-xl">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Code: {room.id}
                  </span>
                  <h2 className="text-xl font-extrabold text-white mt-0.5">{room.groupName}</h2>
                </div>
                <div className="text-right shrink-0">
                  <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-800/90 border border-slate-700 text-xs font-semibold text-amber-300">
                    Budget: {room.budget}
                  </span>
                  <p className="text-[11px] text-slate-400 mt-1">Exchange: {room.eventDate}</p>
                </div>
              </div>

              {room.groupDescription && (
                <div className="mt-2.5 mb-3 bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 text-xs text-slate-300 leading-relaxed flex items-start gap-2">
                  <FileText className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{room.groupDescription}</span>
                </div>
              )}

              {/* Countdown / Reveal Banner */}
              {!isRevealed && timeLeft ? (
                <div className="mt-3 bg-slate-950/80 border border-amber-500/30 rounded-2xl p-3.5 text-center">
                  <p className="text-[11px] uppercase tracking-wider font-bold text-amber-400 mb-2 flex items-center justify-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Secret Match Reveal Countdown
                  </p>
                  <div className="grid grid-cols-4 gap-2 max-w-xs mx-auto">
                    {[
                      { label: 'Days', val: timeLeft.days },
                      { label: 'Hrs', val: timeLeft.hours },
                      { label: 'Min', val: timeLeft.mins },
                      { label: 'Sec', val: timeLeft.secs },
                    ].map((unit) => (
                      <div key={unit.label} className="bg-slate-900 border border-slate-800 rounded-xl py-2">
                        <div className="text-lg font-extrabold font-mono text-white leading-none">
                          {unit.val}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1">{unit.label}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="mt-3 bg-emerald-500/15 border border-emerald-500/30 rounded-2xl p-3 text-center">
                  <p className="text-xs font-bold text-emerald-300 flex items-center justify-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    Names Are Shuffled! Tap your name below & enter your password.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 mt-4">
                <button
                  onClick={() => copyInviteMessage(true)}
                  className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share on WhatsApp
                </button>
                <button
                  onClick={() => copyInviteMessage(false)}
                  className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  {copiedType === 'invite' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Invite Text
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Self-Registration Callout */}
            {!isRevealed && (
              <div className="bg-gradient-to-r from-rose-600/20 to-amber-500/10 border border-rose-500/30 rounded-2xl p-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white">Not on the list yet?</h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Add your name, description & secret password before the timer hits 0.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setShowJoinModal(true);
                    setJoinError('');
                  }}
                  className="shrink-0 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-rose-950/50 transition cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  Join Group
                </button>
              </div>
            )}

            {/* Participants Grid */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-rose-400" />
                  Joined Players ({participantsList.length})
                </h3>
                <span className="text-[11px] text-slate-400">Tap your name to unlock</span>
              </div>

              {participantsList.length === 0 ? (
                <div className="bg-slate-900/60 border border-dashed border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-400">
                  No one has joined yet. Tap <strong className="text-white">Join Group</strong> above to add yourself first!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {participantsList.map((person) => (
                    <button
                      key={person.name}
                      onClick={() => handlePersonCardClick(person)}
                      className="p-3.5 rounded-2xl border bg-slate-900 hover:bg-slate-800/90 border-slate-800 hover:border-rose-500/50 text-left transition flex items-start justify-between gap-2 group cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-white truncate group-hover:text-rose-300 transition">
                          {person.name}
                        </p>
                        {person.description ? (
                          <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                            {person.description}
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {isRevealed ? 'Enter password to reveal' : 'Joined & locked'}
                          </p>
                        )}
                      </div>
                      <div className="w-8 h-8 rounded-xl bg-slate-800 group-hover:bg-rose-500/20 text-slate-400 group-hover:text-rose-400 flex items-center justify-center shrink-0 transition">
                        <Lock className="w-4 h-4" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* REVEAL / PLAYER DASHBOARD VIEW */}
        {view === 'reveal' && room && unlockedPerson && (
          <div className="space-y-5">
            <button
              onClick={() => {
                setView('lobby');
                setUnlockedPerson(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Lock & Return to Group
            </button>

            <div className="bg-gradient-to-b from-rose-950/70 via-slate-900 to-slate-900 border border-rose-500/30 rounded-3xl p-6 text-center shadow-2xl relative overflow-hidden">
              <span className="inline-block px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold mb-3">
                Unlocked for {unlockedPerson}
              </span>

              {isRevealed && room.assignments?.[unlockedPerson] ? (
                <>
                  <p className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
                    You are Secret Santa for
                  </p>
                  <div className="my-4 py-5 px-4 rounded-2xl bg-slate-950/90 border border-amber-500/40 shadow-inner">
                    <div className="text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-yellow-300 to-rose-300">
                      🎁 {room.assignments[unlockedPerson]}
                    </div>
                  </div>

                  {(() => {
                    const gifteeObj = participantsList.find(
                      (p) => p.name === room.assignments[unlockedPerson]
                    );
                    return (
                      <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 text-left space-y-2.5">
                        {gifteeObj?.description && (
                          <div>
                            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              About {gifteeObj.name}
                            </div>
                            <p className="text-xs text-slate-300 mt-0.5">{gifteeObj.description}</p>
                          </div>
                        )}
                        <div>
                          <div className="flex items-center justify-between text-xs font-bold text-amber-300">
                            <span>{gifteeObj?.name}&apos;s Wishlist Hints</span>
                            <span className="text-[11px] text-slate-400 font-normal">
                              Budget: {room.budget}
                            </span>
                          </div>
                          <p className="text-sm text-slate-200 leading-relaxed mt-1">
                            {gifteeObj?.wishlist
                              ? gifteeObj.wishlist
                              : "They haven't added wishlist hints yet—check back later!"}
                          </p>
                        </div>
                      </div>
                    );
                  })()}
                </>
              ) : (
                <div className="my-3 bg-slate-950/80 border border-amber-500/30 rounded-2xl p-5 space-y-2">
                  <Clock className="w-7 h-7 text-amber-400 mx-auto" />
                  <h3 className="text-base font-bold text-white">Waiting for Draw Time</h3>
                  <p className="text-xs text-slate-400">
                    Your spot is locked in! Come back with your password when the countdown ends to see who you got.
                  </p>
                  {timeLeft && (
                    <div className="text-sm font-mono font-bold text-amber-300 pt-1">
                      {timeLeft.days}d : {timeLeft.hours}h : {timeLeft.mins}m : {timeLeft.secs}s
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Edit Own Description & Wishlist */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">Your Profile & Wishlist</h3>
                  <p className="text-xs text-slate-400">
                    Only your Secret Santa sees this when matched
                  </p>
                </div>
                {!editingWishlist && (
                  <button
                    onClick={() => setEditingWishlist(true)}
                    className="text-xs font-semibold text-rose-400 hover:text-rose-300 flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                )}
              </div>

              {editingWishlist ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      About You / Description
                    </label>
                    <input
                      type="text"
                      value={descDraft}
                      onChange={(e) => setDescDraft(e.target.value)}
                      placeholder="e.g., Coffee addict, size L"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Wishlist Hints
                    </label>
                    <textarea
                      rows={3}
                      value={wishlistDraft}
                      onChange={(e) => setWishlistDraft(e.target.value)}
                      placeholder="e.g., Scented candles, dark chocolate, desk accessories..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={handleSaveProfileUpdate}
                      disabled={savingProfile}
                      className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                    >
                      {savingProfile ? 'Saving...' : 'Save Changes'}
                    </button>
                    <button
                      onClick={() => setEditingWishlist(false)}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-1.5 text-xs">
                  <p className="text-slate-400">
                    <strong className="text-slate-300">About:</strong>{' '}
                    {descDraft || 'No description added'}
                  </p>
                  <p className="text-slate-400">
                    <strong className="text-slate-300">Wishlist:</strong>{' '}
                    {wishlistDraft || 'No hints added yet'}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* SELF-JOIN MODAL */}
      {showJoinModal && room && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleJoinGroupSubmit}
            className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-white text-base">Join {room.groupName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowJoinModal(false)}
                className="text-slate-400 hover:text-white text-xs"
              >
                Close
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Your Name
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newPlayerName}
                  onChange={(e) => setNewPlayerName(e.target.value)}
                  placeholder="e.g., Christian"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Create Your Secret Password
                </label>
                <div className="relative">
                  <input
                    type={showNewPlayerPass ? 'text' : 'password'}
                    value={newPlayerPass}
                    onChange={(e) => setNewPlayerPass(e.target.value)}
                    placeholder="Any password you'll remember"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPlayerPass(!showNewPlayerPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showNewPlayerPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  You&apos;ll use this password to unlock your secret match later.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Short Description About You (Optional)
                </label>
                <input
                  type="text"
                  value={newPlayerDesc}
                  onChange={(e) => setNewPlayerDesc(e.target.value)}
                  placeholder="e.g., Gym lover, size M, loves tech"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Wishlist Hints (Optional)
                </label>
                <textarea
                  rows={2}
                  value={newPlayerWishlist}
                  onChange={(e) => setNewPlayerWishlist(e.target.value)}
                  placeholder="e.g., Books, sneakers, dark chocolate..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            {joinError && (
              <p className="text-xs text-rose-400 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {joinError}
              </p>
            )}

            <button
              type="submit"
              disabled={joiningPlayer}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold transition cursor-pointer disabled:opacity-50"
            >
              {joiningPlayer ? 'Joining...' : 'Join & Lock My Spot'}
            </button>
          </form>
        </div>
      )}

      {/* PASSWORD UNLOCK MODAL */}
      {selectedPerson && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleVerifyParticipantPassword}
            className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center">
                  <Unlock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Hi, {selectedPerson.name}!</h3>
                  <p className="text-[11px] text-slate-400">
                    Enter your secret password to continue
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPerson(null)}
                className="text-slate-400 hover:text-white text-xs"
              >
                Close
              </button>
            </div>

            <div className="relative">
              <input
                type={showAttemptPass ? 'text' : 'password'}
                autoFocus
                value={passwordAttempt}
                onChange={(e) => setPasswordAttempt(e.target.value)}
                placeholder="Enter your password"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-3.5 pr-10 py-3 text-sm text-white focus:outline-none focus:border-rose-500"
              />
              <button
                type="button"
                onClick={() => setShowAttemptPass(!showAttemptPass)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                {showAttemptPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {passwordError && (
              <p className="text-xs text-rose-400 text-center">{passwordError}</p>
            )}

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold transition cursor-pointer"
            >
              {isRevealed ? 'Unlock & Reveal Match' : 'Unlock My Profile'}
            </button>
          </form>
        </div>
      )}

      {/* HOST CONTROLS MODAL */}
      {showAdminModal && room && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-white text-base">Host Controls</h3>
              </div>
              <button
                onClick={() => setShowAdminModal(false)}
                className="text-slate-400 hover:text-white text-xs"
              >
                Close
              </button>
            </div>

            {!adminAuthenticated ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (adminPassAttempt.trim() === room.adminPassword) {
                    setAdminAuthenticated(true);
                    setAdminError('');
                  } else {
                    setAdminError('Wrong Host password.');
                  }
                }}
                className="space-y-3"
              >
                <p className="text-xs text-slate-400">
                  Enter your Host Password to manage players or reveal early. Matches stay completely hidden from you.
                </p>
                <div className="relative">
                  <input
                    type={showAdminAttemptPass ? 'text' : 'password'}
                    autoFocus
                    value={adminPassAttempt}
                    onChange={(e) => setAdminPassAttempt(e.target.value)}
                    placeholder="Enter Host password"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-3.5 pr-10 py-3 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminAttemptPass(!showAdminAttemptPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showAdminAttemptPass ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {adminError && <p className="text-xs text-rose-400 text-center">{adminError}</p>}
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold transition cursor-pointer"
                >
                  Open Host Dashboard
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 text-xs text-slate-300 flex items-center justify-between">
                  <span>
                    Status:{' '}
                    <strong className={isRevealed ? 'text-emerald-400' : 'text-amber-400'}>
                      {isRevealed ? 'Drawn & Revealed' : 'Waiting for Timer'}
                    </strong>
                  </span>
                  <span>{participantsList.length} Players</span>
                </div>

                {!isRevealed && (
                  <button
                    onClick={handleTriggerDrawNow}
                    disabled={adminActionLoading}
                    className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Reveal Now (Skip Countdown)
                  </button>
                )}

                {adminError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{adminError}</span>
                  </div>
                )}

                {/* Exclusions */}
                {participantsList.length >= 2 && (
                  <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3 space-y-2">
                    <div className="text-xs font-bold text-slate-200">
                      Pair Exclusions (e.g., Couples)
                    </div>
                    <div className="flex gap-1.5 items-center">
                      <select
                        value={exA}
                        onChange={(e) => setExA(e.target.value)}
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                      >
                        <option value="">Person 1</option>
                        {participantsList.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <span className="text-slate-500 text-xs">≠</span>
                      <select
                        value={exB}
                        onChange={(e) => setExB(e.target.value)}
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                      >
                        <option value="">Person 2</option>
                        {participantsList.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleAddExclusionInAdmin}
                        disabled={adminActionLoading}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                      >
                        Add
                      </button>
                    </div>
                    {exError && <p className="text-[11px] text-rose-400">{exError}</p>}
                    {(room.exclusions || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {room.exclusions.map((ex, idx) => (
                          <span
                            key={idx}
                            className="text-[11px] bg-slate-900 border border-slate-700 px-2 py-0.5 rounded-md text-slate-300"
                          >
                            {ex.personA} ≠ {ex.personB}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Manage Players */}
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {participantsList.map((p) => (
                    <div
                      key={p.name}
                      className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-white block truncate">{p.name}</span>
                        {p.description && (
                          <span className="text-[10px] text-slate-400 block truncate">
                            {p.description}
                          </span>
                        )}
                      </div>

                      {confirmDeleteName === p.name ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDeleteParticipant(p.name)}
                            disabled={adminActionLoading}
                            className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteName(null)}
                            className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-[11px]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleResetParticipantPassword(p.name)}
                            disabled={adminActionLoading}
                            className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-900"
                            title="Reset forgotten password to santa123"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Reset Pass
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteName(p.name)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                            title={`Remove ${p.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}