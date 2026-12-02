import { ensureParticipantSession, isSupabaseConfigured, supabase } from './supabase.js';

const questions = [
  { setup: 'Imagine you are a new Scout at roll call, moments before the gates open.', prompt: 'How many Attack on Titan characters can you name before the alarm sounds?' },
  { setup: 'Imagine you are Mikasa in the middle of a rescue mission.', prompt: 'A Titan has cornered a Scout beyond the walls. Your blades are cracked, your gas is nearly gone, and Eren is calling from the opposite direction. What do you do?' },
  { setup: 'Imagine the gate has fallen and every second forces a choice.', prompt: 'You can save your squad or chase the Titan that took someone you love. Which do you choose, and what will it cost you?' },
  { setup: 'Imagine you are Mikasa. Eren turns to you as the walls crumble.', prompt: 'What am I to you?' },
  { setup: 'Imagine you are at the final debrief, after surviving the expedition.', prompt: 'What do you think of the developer who made this site?' }
];

const landing = document.querySelector('#landing');
const questionPage = document.querySelector('#questionPage');
const input = document.querySelector('#answerText');
const form = document.querySelector('#answerForm');
const submitButton = document.querySelector('#submitButton');
const questionText = document.querySelector('#questionText');
const completeStatus = document.querySelector('#completeStatus');
const setupStatus = document.querySelector('#setupStatus');
const statusText = setupStatus.querySelector('p');
const startButton = document.querySelector('#startButton');
const landingStatus = document.querySelector('#landingStatus');
const connectionStatus = document.querySelector('#connectionStatus');
let participantId = null;
let starting = false;
const questionSetVersion = 'expedition-questions-v9';
if (sessionStorage.getItem('aot-question-version') !== questionSetVersion) {
  sessionStorage.setItem('aot-question-version', questionSetVersion);
  sessionStorage.setItem('aot-turn', '0');
  sessionStorage.removeItem('aot-session-id');
}
let turn = Number(sessionStorage.getItem('aot-turn') || 0);
let locked = false;
let sessionId = sessionStorage.getItem('aot-session-id');
let submitAudioContext = null;

if (!sessionId) {
  sessionId = crypto.randomUUID();
  sessionStorage.setItem('aot-session-id', sessionId);
}

function participantLabel() {
  return `Scout-${sessionId.slice(0, 6).toUpperCase()}`;
}

function playSubmitSound() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;

  try {
    submitAudioContext ||= new AudioContextClass();
    const context = submitAudioContext;
    if (context.state === 'suspended') void context.resume();

    const now = context.currentTime;
    for (const tone of [
      { frequency: 520, endFrequency: 260, type: 'triangle', volume: 0.045, length: 0.13 },
      { frequency: 145, endFrequency: 78, type: 'sine', volume: 0.07, length: 0.1 }
    ]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = tone.type;
      oscillator.frequency.setValueAtTime(tone.frequency, now);
      oscillator.frequency.exponentialRampToValueAtTime(tone.endFrequency, now + tone.length);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(tone.volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.length);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now);
      oscillator.stop(now + tone.length + 0.01);
    }
  } catch {
    // Audio is optional; submission must work even if the browser blocks it.
  }
}

function playExpeditionSound() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;

  try {
    submitAudioContext ||= new AudioContextClass();
    const context = submitAudioContext;
    if (context.state === 'suspended') void context.resume();

    const now = context.currentTime;
    const notes = [
      { frequency: 196, endFrequency: 392, volume: 0.045, delay: 0 },
      { frequency: 247, endFrequency: 494, volume: 0.035, delay: 0.07 },
      { frequency: 294, endFrequency: 587, volume: 0.025, delay: 0.14 }
    ];
    for (const note of notes) {
      const oscillator = context.createOscillator();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      const startAt = now + note.delay;
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(note.frequency, startAt);
      oscillator.frequency.exponentialRampToValueAtTime(note.endFrequency, startAt + 0.38);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(700, startAt);
      filter.frequency.exponentialRampToValueAtTime(2200, startAt + 0.28);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(note.volume, startAt + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.55);
      oscillator.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + 0.56);
    }
  } catch {
    // Audio is optional; the expedition should start if audio is unavailable.
  }
}

function updateStartState() {
  startButton.disabled = starting;
}

function showSetupMessage(message) {
  statusText.textContent = message;
  setupStatus.classList.add('visible');
}

function sessionErrorMessage(error) {
  if (error?.code === 'anonymous_provider_disabled' || /anonymous.*sign.?in.*disabled/i.test(error?.message || '')) {
    return 'Anonymous sign-ins are disabled in Supabase. In Authentication → Sign In / Providers, enable Anonymous sign-ins, then press Submit again. Your answer will stay on this screen.';
  }
  return `Could not connect to the response service: ${error?.message || 'unknown error'}. Your answer will stay on this screen; press Submit to retry.`;
}

function setQuestion() {
  const question = questions[turn % questions.length];
  document.querySelector('#scenePrompt').textContent = question.setup;
  questionText.textContent = question.prompt;
}

function setActivePage() {
  landing.classList.remove('active');
  questionPage.classList.add('active');
  setQuestion();
  input.focus();
}

function advanceQuestion() {
  turn += 1;
  sessionStorage.setItem('aot-turn', String(turn));
  locked = false;
  form.reset();
  if (turn >= questions.length) {
    document.querySelector('#farewellScreen').classList.add('visible');
    return;
  }
  input.readOnly = false;
  submitButton.disabled = false;
  submitButton.textContent = 'Submit answer';
  connectionStatus.textContent = '';
  setQuestion();
  input.focus();
}

function responseKey(questionNo) {
  return { participant_id: participantId, session_id: sessionId, question_no: questionNo };
}

updateStartState();
submitButton.addEventListener('click', playSubmitSound);
startButton.addEventListener('click', playExpeditionSound);

startButton.addEventListener('click', async () => {
  landingStatus.textContent = '';
  if (!isSupabaseConfigured) {
    landingStatus.textContent = 'The response service is not configured yet. Please try again later.';
    return;
  }
  starting = true;
  startButton.disabled = true;
  connectionStatus.textContent = 'Opening the question…';
  setActivePage();
  try {
    const session = await ensureParticipantSession();
    participantId = session.user.id;
    connectionStatus.textContent = '';
  } catch (error) {
    connectionStatus.textContent = sessionErrorMessage(error);
  } finally {
    starting = false;
    updateStartState();
  }
});

document.querySelector('#backButton').addEventListener('click', () => {
  setupStatus.classList.remove('visible');
  questionPage.classList.remove('active');
  landing.classList.add('active');
});

document.querySelector('#nextButton').addEventListener('click', () => {
  completeStatus.classList.remove('visible');
  locked = false;
  form.reset();
  input.readOnly = false;
  submitButton.disabled = false;
  submitButton.textContent = 'Submit answer  ↗';
  setQuestion();
  input.focus();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (locked) return;
  const answer = input.value.trim();
  if (!answer) { input.focus(); return; }
  if (!supabase) {
    connectionStatus.textContent = 'The response service is not configured. Your answer will stay on this screen.';
    return;
  }

  if (!participantId) {
    submitButton.disabled = true;
    connectionStatus.textContent = 'Connecting to the response service…';
    try {
      const session = await ensureParticipantSession();
      participantId = session.user.id;
      connectionStatus.textContent = '';
    } catch (error) {
      connectionStatus.textContent = sessionErrorMessage(error);
      submitButton.disabled = false;
      return;
    }
  }

  locked = true;
  input.readOnly = true;
  submitButton.disabled = true;
  submitButton.textContent = 'Sealing…';
  const questionNo = turn;

  try {
    const key = responseKey(questionNo);
    const draft = await supabase.from('responses').upsert({
      ...key,
      username: participantLabel(),
      question: questionText.textContent,
      typed_text: '',
      status: 'typing'
    }, { onConflict: 'participant_id,session_id,question_no' });
    if (draft.error) throw draft.error;

    const submitted = await supabase.from('responses').update({
      final_answer: answer,
      status: 'submitted'
    }).match(key).eq('status', 'typing');
    if (submitted.error) throw submitted.error;
    advanceQuestion();
  } catch (error) {
    completeStatus.querySelector('h2').textContent = 'Could not confirm save.';
    completeStatus.querySelector('p').textContent = `This answer is locked to prevent duplicate submissions. Check your connection or ask the admin to verify it. (${error.message})`;
    document.querySelector('#nextButton').hidden = true;
    completeStatus.classList.add('visible');
  }
});
