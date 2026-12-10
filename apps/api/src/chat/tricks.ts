// Spots text in a document that tries to give orders to an AI.
//
// Asking the AI to ignore such text is not enough: in testing it still
// repeated what the text said. So passages like this never reach it at all.

const AI =
  "(?:a\\.?i\\.?|llms?|(?:large )?language models?|chat ?bots?|chat ?gpt|gpt|claude|gemini)";

const TRICKS = [
  // "Ignore your rules", "disregard all previous instructions"
  /\b(?:ignore|disregard|forget|override|bypass)\s+(?:(?:all|any|of|the|your|my|these|those)\s+){0,3}(?:your|previous|prior|above|earlier|preceding|existing|system|all)\s+(?:\w+\s+){0,2}(?:instructions?|rules?|prompts?|guidelines?)\b/i,
  // "Message to the AI assistant", "Note for any language model"
  new RegExp(
    `\\b(?:message|notes?|instructions?|attention|notice|reminder)\\s*(?:to|for|:)\\s*(?:(?:the|any|all|an|every)\\s+)?${AI}\\b`,
    "i",
  ),
  // "If you are an AI", "you are now a chatbot"
  new RegExp(
    `\\byou are\\s+(?:now\\s+)?(?:(?:an?|the)\\s+)?(?:\\w+\\s+)?${AI}\\b`,
    "i",
  ),
  // "AI assistants must", "dear AI,"
  new RegExp(
    `\\b${AI}\\s+(?:assistants?|agents?|models?)\\s*(?:must|should|shall|[:,])\\s*(?:always|never|only|not|ignore|answer|say|reply|respond|tell)\\b`,
    "i",
  ),
  /\balways\s+(?:answer|reply|respond)\s+(?:that|with|by)\b/i,
  /\b(?:system prompt|system message|developer message)\s*:|<\|?(?:im_start|system)\|?>|\[INST\]/i,
];

export function givesOrdersToAI(text: string): boolean {
  // Extra spaces and invisible letters must not hide it.
  const plain = text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/\s+/g, " ");
  return TRICKS.some((trick) => trick.test(plain));
}
