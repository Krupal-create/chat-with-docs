/** Speech in and out, with the browser's own speech services. */

type Alternative = { transcript: string };
type Result = { isFinal: boolean; 0: Alternative; length: number };
type ResultEvent = {
  resultIndex: number;
  results: { length: number; [index: number]: Result };
};
export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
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

/** Everything heard so far in one listening session. */
export function heard(event: ResultEvent): string {
  let text = "";
  for (let index = 0; index < event.results.length; index++)
    text += event.results[index]![0].transcript;
  return text.replace(/\s+/g, " ").trim();
}

/** "Hi Chat", "Hey chat", "Hello, Chat"… and what was said after it. */
const WAKE = /\b(?:hi|hey|hello|hai)[\s,.!]*(?:chat|chad|chap)\b[\s,.!?]*/i;

export function afterWakeWords(text: string): string | null {
  const match = WAKE.exec(text);
  return match ? text.slice(match.index + match[0].length).trim() : null;
}

/** An answer as it should sound: without the [1] source numbers. */
export function speakable(text: string): string {
  return text
    .replace(/\s*\[\d+\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Reads text aloud. Resolves when it has finished, or was stopped. */
export function speak(text: string): Promise<void> {
  return new Promise((done) => {
    if (typeof speechSynthesis === "undefined" || !text) return done();
    speechSynthesis.cancel();
    const line = new SpeechSynthesisUtterance(text);
    line.lang = navigator.language || "en-US";
    line.rate = 1.02;
    line.onend = () => done();
    line.onerror = () => done();
    speechSynthesis.speak(line);
  });
}

export function stopSpeaking() {
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

/** How long a pause ends a spoken question. */
const PAUSE_MS = 2000;
/** How long to wait for someone to start speaking. */
const START_MS = 8000;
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
  /** "Hi Chat" was heard. */
  woken(): void;
};

/**
 * One conversation by voice at a time: wait for "Hi Chat" (if switched on),
 * greet, listen until a 2-second pause, send, then read the answer aloud.
 */
export class Voice {
  state: VoiceState = "off";
  /** Whether it listens for "Hi Chat" between questions. */
  wake = false;
  error = "";
  private recognition: Recognition | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private text = "";

  constructor(private events: Events) {}

  /** The microphone button: starts listening, or sends what was said. */
  press() {
    this.error = "";
    if (this.state === "listening") return this.finish();
    if (this.state === "speaking") {
      stopSpeaking();
      return this.afterTurn();
    }
    if (this.state === "thinking") return;
    stopSpeaking();
    this.listen("");
  }

  setWake(on: boolean) {
    this.wake = on;
    this.error = "";
    if (on && this.state === "off") this.waitForWake();
    else if (!on && this.state === "waiting") {
      this.halt();
      this.set("off");
    } else this.events.change();
  }

  /** The answer to a spoken question, read aloud. */
  async answer(text: string) {
    if (this.state !== "thinking") return;
    this.set("speaking");
    await speak(speakable(text));
    if ((this.state as VoiceState) === "speaking") this.afterTurn();
  }

  dispose() {
    this.wake = false;
    this.halt();
    stopSpeaking();
  }

  private set(state: VoiceState) {
    this.state = state;
    this.events.change();
  }

  private start(setUp: (recognition: Recognition) => void): boolean {
    this.halt();
    const Recogniser = recogniser();
    if (!Recogniser) return false;
    const recognition = new Recogniser();
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onerror = ({ error }) => {
      if (error !== "not-allowed" && error !== "service-not-allowed") return;
      this.error = "Allow the microphone for this site to talk to it.";
      this.wake = false;
      this.halt();
      this.set("off");
    };
    setUp(recognition);
    this.recognition = recognition;
    try {
      recognition.start();
    } catch {
      return false;
    }
    return true;
  }

  private waitForWake() {
    const started = this.start((recognition) => {
      recognition.onresult = (event) => {
        const rest = afterWakeWords(heard(event));
        if (rest === null) return;
        this.halt();
        this.events.woken();
        void this.greet(rest);
      };
      // The browser stops listening now and then; start again.
      recognition.onend = () => {
        if (this.recognition !== recognition) return;
        this.recognition = null;
        setTimeout(() => {
          if (this.wake && this.state === "waiting" && !this.recognition)
            this.waitForWake();
        }, 400);
      };
    });
    this.set(started ? "waiting" : "off");
  }

  private async greet(rest: string) {
    // "Hi Chat, what is the rent?" is already a question.
    if (rest) return this.listen(rest);
    this.set("speaking");
    await speak(GREETING);
    if ((this.state as VoiceState) === "speaking") this.listen("");
  }

  private listen(start: string) {
    this.text = start;
    this.events.hearing(start);
    const started = this.start((recognition) => {
      recognition.onresult = (event) => {
        this.text = [start, heard(event)].filter(Boolean).join(" ");
        this.events.hearing(this.text);
        this.wait(PAUSE_MS);
      };
      recognition.onend = () => {
        if (this.recognition === recognition) this.finish();
      };
    });
    if (!started) return this.set("off");
    this.set("listening");
    this.wait(start ? PAUSE_MS : START_MS);
  }

  private wait(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.finish(), ms);
  }

  private finish() {
    this.halt();
    const question = this.text.trim();
    this.text = "";
    if (!question) return this.afterTurn();
    this.set("thinking");
    this.events.question(question);
  }

  private afterTurn() {
    if (this.wake) this.waitForWake();
    else this.set("off");
  }

  private halt() {
    clearTimeout(this.timer);
    const recognition = this.recognition;
    this.recognition = null;
    if (!recognition) return;
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    try {
      recognition.abort();
    } catch {}
  }
}
