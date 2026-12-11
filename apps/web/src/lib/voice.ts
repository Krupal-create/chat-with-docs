/** Speech in and out, with the browser's own speech services. */

type Alternative = { transcript: string; confidence: number };
type Result = { isFinal: boolean; 0: Alternative; length: number };
type ResultEvent = {
  resultIndex: number;
  results: { length: number; [index: number]: Result };
};
export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: ResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

type RecognitionClass = new () => Recognition;

/** The browser's speech recogniser, or null where there isn't one. */
export function recogniser(): RecognitionClass | null {
  if (typeof window === "undefined") return null;
  const found = window as unknown as {
    SpeechRecognition?: RecognitionClass;
    webkitSpeechRecognition?: RecognitionClass;
  };
  return found.SpeechRecognition ?? found.webkitSpeechRecognition ?? null;
}

/** What was heard from result `from` on, and whether it is finished. */
export function heard(event: ResultEvent, from = 0) {
  let text = "";
  let done = true;
  let sure = 1;
  for (let index = from; index < event.results.length; index++) {
    const result = event.results[index]!;
    text += result[0].transcript;
    if (!result.isFinal) done = false;
    // Browsers give 0 when they don't know; only real scores count.
    else if (result[0].confidence > 0)
      sure = Math.min(sure, result[0].confidence);
  }
  return { text: text.replace(/\s+/g, " ").trim(), done, sure };
}

/** "Turn off voice", "voice off", "stop listening"… */
const OFF =
  /\b(?:(?:turn|switch|shut)\s+(?:off|of)\s+(?:the\s+)?(?:voice|assistant|mic|microphone|listening)|(?:voice|assistant|mic)\s+off|stop\s+listening)\b/i;

export const saysOff = (text: string) => OFF.test(text);

/** Words that may be the start of "turn off voice": not typed meanwhile. */
const MAYBE_OFF =
  /^(?:please\s+)?(?:(?:turn|switch|shut)(?:\s+(?:off|of)\b.*)?|stop(?:\s+listening)?|(?:voice|assistant)(?:\s+off)?)$/i;

/** "Hi Chat", "Hey chat", "Hello, Chat"… and what was said after it. */
const WAKE = /\b(?:hi|hey|hello|hai)[\s,.!]*(?:chat|chad|chap)\b[\s,.!?]*/i;

export function afterWakeWords(text: string): string | null {
  const match = WAKE.exec(text);
  return match ? text.slice(match.index + match[0].length).trim() : null;
}

/** An answer as it should sound: without the [1] source numbers. */
export function speakable(text: string): string {
  return (
    text
      // The note about a tricky document is for reading, not for hearing.
      .replace(/I ignored part of [^\n]*?control the answers\./g, "")
      .replace(/\s*\[\d+\]/g, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}

// Kept here while speaking: Chrome forgets to say it has finished when the
// line it is reading is no longer referenced anywhere.
let reading: SpeechSynthesisUtterance[] = [];

/** Splits text into sentences short enough for every browser to read. */
function lines(text: string): string[] {
  const sentences = text.match(/[^.!?]+[.!?]*/g) ?? [text];
  const out: string[] = [];
  for (const sentence of sentences) {
    const last = out.at(-1);
    if (last && last.length + sentence.length < 180)
      out[out.length - 1] += sentence;
    else out.push(sentence);
  }
  return out.map((line) => line.trim()).filter(Boolean);
}

/** Reads text aloud. Resolves when it has finished, or was stopped. */
export function speak(text: string): Promise<void> {
  return new Promise((done) => {
    if (typeof speechSynthesis === "undefined" || !text) return done();
    speechSynthesis.cancel();
    const parts = lines(text);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearInterval(watch);
      reading = [];
      done();
    };
    reading = parts.map((part, index) => {
      const line = new SpeechSynthesisUtterance(part);
      line.lang = navigator.language || "en-US";
      line.rate = 1.02;
      line.onerror = finish;
      if (index === parts.length - 1) line.onend = finish;
      return line;
    });
    reading.forEach((line) => speechSynthesis.speak(line));
    // In case the browser never says it has finished.
    let quiet = 0;
    const watch = setInterval(() => {
      quiet =
        speechSynthesis.speaking || speechSynthesis.pending ? 0 : quiet + 1;
      if (quiet >= 3) finish();
    }, 400);
  });
}

/**
 * The language to listen for. English accents differ a lot, so in India it
 * listens for Indian English even when the browser is set to US English.
 */
export function language(): string {
  const english =
    navigator.languages?.find((lang) => lang.startsWith("en")) ??
    (navigator.language?.startsWith("en") ? navigator.language : undefined);
  if (!english) return navigator.language || "en-US";
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (zone === "Asia/Kolkata" || zone === "Asia/Calcutta") return "en-IN";
  return english;
}

export function stopSpeaking() {
  if (typeof speechSynthesis === "undefined") return;
  reading = [];
  speechSynthesis.cancel();
}

/** After the last words, how long a pause means the question is finished.
 * Browsers mark words final at any short breath, so this waits a little. */
const DONE_MS = 1000;
/** Without final words, how long a pause still ends a question. */
const PAUSE_MS = 1600;
/** After the mic button or the greeting: how long to wait for words. */
const START_MS = 8000;
/** After an answer: how long a follow-up needs no "Hi Chat". */
const FOLLOW_UP_MS = 15000;
export const GREETING = "Hi! What would you like to know from your documents?";

export type VoiceState =
  "off" | "waiting" | "listening" | "thinking" | "speaking";

type Events = {
  /** Something changed that the screen shows. */
  change(): void;
  /** The words heard so far, to show in the question box. */
  hearing(text: string): void;
  /** A finished spoken question. */
  question(text: string): void;
  /** Voice was used, so the chat should be on screen. */
  woken(): void;
  /** The assistant was switched on or off, to remember for next time. */
  switched(on: boolean): void;
  /** Whether the person is typing a question by hand. */
  typing(): boolean;
};

/**
 * A voice assistant. While it is on, the microphone stays open, so nothing
 * said is cut off: any question is typed and sent when the speaker finishes,
 * "Hi Chat" alone gets a greeting, and "turn off voice" switches it off.
 * Answers to spoken questions are read aloud. The mic button asks one
 * question even while the assistant is off.
 */
export class Voice {
  state: VoiceState = "off";
  /** Whether the assistant is on. */
  on = false;
  error = "";
  private recognition: Recognition | null = null;
  /** Whether the microphone should be open now. */
  private wanted = false;
  private ending = false;
  /** Results before this one belong to something already handled. */
  private from = 0;
  private text = "";
  /** Whether the person is answering a follow-up, so silence is fine. */
  private following = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private events: Events) {}

  /** Turns the assistant on or off. */
  setOn(on: boolean) {
    this.on = on;
    this.error = "";
    this.events.switched(on);
    if (on) void this.start();
    else if (this.state === "waiting" || this.state === "listening")
      this.stop();
    else this.events.change();
  }

  /** Asks for the microphone, so the browser shows its question again. */
  private async start() {
    this.events.change();
    try {
      const stream = await navigator.mediaDevices?.getUserMedia({
        audio: true,
      });
      stream?.getTracks().forEach((track) => track.stop());
    } catch (reason) {
      const missing = (reason as Error).name === "NotFoundError";
      return this.fail(
        missing
          ? "Voice is off: no microphone was found."
          : "Voice is off: the microphone is blocked. Allow it in the site settings, by the web address, then switch this on.",
      );
    }
    if (this.on && this.state === "off") this.wait();
  }

  /** The microphone button: listens for one question, or sends it now. */
  press() {
    this.error = "";
    if (this.state === "listening") return this.send();
    if (this.state === "speaking") {
      stopSpeaking();
      return this.afterTurn();
    }
    if (this.state === "thinking") return;
    stopSpeaking();
    this.listenFor(START_MS);
  }

  /** The answer to a spoken question, read aloud, then a follow-up. */
  async answer(text: string) {
    if (this.state !== "thinking") return;
    this.set("speaking");
    await speak(speakable(text));
    if ((this.state as VoiceState) !== "speaking") return;
    if (this.on) this.listenFor(FOLLOW_UP_MS, true);
    else this.stop();
  }

  /** Whether it is waiting for a follow-up question. */
  get followingUp() {
    return this.state === "listening" && this.following;
  }

  dispose() {
    this.on = false;
    clearTimeout(this.timer);
    this.close();
    stopSpeaking();
    this.state = "off";
  }

  private set(state: VoiceState) {
    this.state = state;
    this.events.change();
  }

  /** Waits for "Hi Chat", a question, or "turn off voice". */
  private wait() {
    clearTimeout(this.timer);
    this.set("waiting");
    this.open();
  }

  /** Listens for a question that is surely meant for us. */
  private listenFor(ms: number, followUp = false) {
    this.text = "";
    this.following = followUp;
    this.events.hearing("");
    this.set("listening");
    this.open();
    this.later(ms);
  }

  private later(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.send(), ms);
  }

  private onHeard(event: ResultEvent) {
    if (this.state !== "waiting" && this.state !== "listening") return;
    const { text, done } = heard(event, this.from);
    if (!text) return;
    if (done) this.from = event.results.length;

    if (saysOff(text)) {
      this.events.hearing("");
      this.text = "";
      this.setOn(false);
      void speak("Voice assistant off.");
      return;
    }
    // Perhaps "turn off voice" on its way: wait before typing it.
    if (!done && MAYBE_OFF.test(text)) return;

    const rest = afterWakeWords(text);
    if (this.state === "waiting") {
      // Until "Hi Chat", nothing is typed or sent: talk in the room is
      // not for us.
      if (rest === null) return;
      this.events.woken();
      if (!rest) {
        if (done) void this.greet();
        return;
      }
      // "Hi Chat, what is the rent?": the question has already started.
      this.from = 0;
      this.listenFor(START_MS);
    }

    // "Hi Chat" again while listening: start over with a hello.
    if (rest === "") {
      if (done) void this.greet();
      return;
    }
    this.following = false;
    this.text = rest ?? text;
    this.events.hearing(this.text);
    // Waits for a short pause, in case the sentence carries on.
    this.later(done ? DONE_MS : PAUSE_MS);
  }

  private async greet() {
    this.events.woken();
    this.events.hearing("");
    this.pause("speaking");
    await speak(GREETING);
    if ((this.state as VoiceState) === "speaking") this.listenFor(START_MS);
  }

  private send() {
    clearTimeout(this.timer);
    const question = this.text.trim();
    this.text = "";
    // Nothing was said: back to waiting for "Hi Chat".
    if (!question) return this.afterTurn();
    this.events.woken();
    // Not listening while it works and speaks, so it never hears itself.
    this.pause("thinking");
    this.events.question(question);
  }

  private afterTurn() {
    if (this.on) this.wait();
    else this.stop();
  }

  private stop() {
    clearTimeout(this.timer);
    this.close();
    this.set("off");
  }

  private pause(state: VoiceState) {
    clearTimeout(this.timer);
    this.close();
    this.set(state);
  }

  /** Opens the microphone, unless it is open, or still closing. */
  private open() {
    this.wanted = true;
    if (this.recognition || this.ending) return;
    const Recogniser = recogniser();
    if (!Recogniser) return this.stop();
    const recognition = new Recogniser();
    recognition.lang = language();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => this.onHeard(event);
    recognition.onerror = ({ error }) => {
      if (error === "not-allowed" || error === "service-not-allowed") {
        this.fail(
          "Voice is off: allow the microphone for this site to use it.",
        );
      } else if (error === "audio-capture") {
        this.fail("Voice is off: no microphone was found.");
      }
    };
    // The browser stops now and then, even mid-session: open it again.
    recognition.onend = () => {
      if (this.recognition === recognition) this.recognition = null;
      this.ending = false;
      if (this.wanted) setTimeout(() => this.wanted && this.open(), 250);
    };
    this.from = 0;
    this.recognition = recognition;
    try {
      recognition.start();
    } catch {
      this.recognition = null;
      setTimeout(() => this.wanted && this.open(), 500);
    }
  }

  private close() {
    this.wanted = false;
    const recognition = this.recognition;
    if (!recognition) return;
    this.recognition = null;
    this.ending = true;
    recognition.onresult = null;
    recognition.onerror = null;
    try {
      recognition.abort();
    } catch {
      this.ending = false;
    }
    // In case the browser never says it has stopped.
    setTimeout(() => {
      if (!this.ending) return;
      this.ending = false;
      if (this.wanted) this.open();
    }, 1500);
  }

  private fail(message: string) {
    this.on = false;
    this.events.switched(false);
    this.error = message;
    this.stop();
    // The browser has already stopped listening, so nothing is closing.
    this.ending = false;
  }
}
