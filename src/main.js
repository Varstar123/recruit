import { ensureParticipantSession, isSupabaseConfigured, supabase } from './supabase.js';

const questions = [
  { setup: '', prompt: 'How many Attack on Titan characters can you name before the alarm sounds?' },
  { setup: 'Imagine you are Mikasa in the middle of a rescue mission.', prompt: 'A Titan has cornered a Scout beyond the walls. Your blades are cracked, your gas is nearly gone, and Eren is calling from the opposite direction. What do you do?' },
  { setup: 'Imagine the gate has fallen and every second forces a choice.', prompt: 'You can save your squad or chase the Titan that took someone you love. Which do you choose, and what will it cost you?' },
  { setup: 'Imagine you are Mikasa on the battlefield. Eren turns toward you; through the chaos, he asks for the truth he has never dared to ask aloud.', prompt: 'What am I to you?' },
  { setup: '', prompt: 'What do you think of the developer who made this site?' },
  { setup: '', prompt: 'Anything else you want to say?' }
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
const scenePrompt = document.querySelector('#scenePrompt');
const expeditionAudio = document.querySelector('#expeditionAudio');
const endingAudio = document.querySelector('#endingAudio');
let participantId = null;
let starting = false;
const questionSetVersion = 'expedition-questions-v11';
if (sessionStorage.getItem('aot-question-version') !== questionSetVersion) {
  sessionStorage.setItem('aot-question-version', questionSetVersion);
  sessionStorage.setItem('aot-turn', '0');
  sessionStorage.removeItem('aot-session-id');
}
let turn = Number(sessionStorage.getItem('aot-turn') || 0);
if (turn >= questions.length) {
  turn = 0;
  sessionStorage.setItem('aot-turn', '0');
  sessionStorage.removeItem('aot-session-id');
}
let locked = false;
let sessionId = sessionStorage.getItem('aot-session-id');
let submitAudioContext = null;
let draftSaveTimer = null;
let draftSaveQueue = Promise.resolve();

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
  expeditionAudio.currentTime = 0;
  const playback = expeditionAudio.play();
  if (playback) playback.catch(() => {});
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
  scenePrompt.textContent = question.setup;
  scenePrompt.hidden = !question.setup;
  questionText.textContent = question.prompt;
}

function setActivePage() {
  landing.classList.remove('active');
  questionPage.classList.add('active', 'arriving');
  setQuestion();
  window.setTimeout(() => {
    questionPage.classList.remove('arriving');
    input.focus();
  }, 2000);
}

function advanceQuestion() {
  turn += 1;
  sessionStorage.setItem('aot-turn', String(turn));
  locked = false;
  form.reset();
  if (turn >= questions.length) {
    const farewellScreen = document.querySelector('#farewellScreen');
    const farewellCredit = farewellScreen.querySelector('.farewell-credit');
    farewellScreen.classList.add('visible');
    endingAudio.currentTime = 0;
    const playback = endingAudio.play();
    if (playback) playback.catch(() => {});
    window.setTimeout(() => {
      farewellCredit.classList.add('revealed');
      window.setTimeout(() => farewellScreen.classList.add('blackout'), 3900);
    }, 6000);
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

function saveTypedDraft(questionNo, text) {
  draftSaveQueue = draftSaveQueue.catch(() => {}).then(async () => {
    if (!participantId) {
      const session = await ensureParticipantSession();
      participantId = session.user.id;
    }
    const result = await supabase.from('responses').upsert({
      ...responseKey(questionNo),
      username: participantLabel(),
      question: questions[questionNo].prompt,
      typed_text: text,
      status: 'typing'
    }, { onConflict: 'participant_id,session_id,question_no' });
    if (result.error) throw result.error;
    if (connectionStatus.textContent.startsWith('Live draft could not be saved:')) {
      connectionStatus.textContent = '';
    }
  });
  return draftSaveQueue;
}

function scheduleTypedDraftSave() {
  if (locked || !supabase) return;
  clearTimeout(draftSaveTimer);
  const questionNo = turn;
  const text = input.value;
  draftSaveTimer = setTimeout(() => {
    saveTypedDraft(questionNo, text).catch((error) => {
      connectionStatus.textContent = `Live draft could not be saved: ${error.message}`;
    });
  }, 500);
}

updateStartState();
submitButton.addEventListener('click', playSubmitSound);
startButton.addEventListener('click', playExpeditionSound);
input.addEventListener('input', scheduleTypedDraftSave);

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
  clearTimeout(draftSaveTimer);
  input.readOnly = true;
  submitButton.disabled = true;
  submitButton.textContent = 'Sealing…';
  const questionNo = turn;

  try {
    await saveTypedDraft(questionNo, answer);
    const key = responseKey(questionNo);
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
