import { describe, expect, it } from "vitest";
import { findQuote, numbersMatch } from "./verify.js";

const passage =
  "12. Leaving early\nThe tenant may end this agreement early, at no\ncost, by giving “60 days’” notice.\nItem | 2023 | 2022\nCost | (340.2) | $310.90";

describe("finding quotes", () => {
  it.each([
    ["the tenant may end THIS agreement", "The tenant may end this agreement"],
    ["early at no cost", "early, at no cost,"],
    ['giving "60 days\'" notice', "giving “60 days’” notice."],
    ["Cost | 340.2 | 310.90", "Cost | (340.2) | $310.90"],
    ["The tenant may … 60 days", "The tenant may … “60 days’”"],
  ])("finds %s", (quote, real) => {
    expect(findQuote(quote, passage)).toBe(real);
  });

  it.each([
    "the landlord may end this agreement", // a changed word
    "giving 90 days notice", // a changed number
    "tenant agreement early", // words left out
    "cost", // too short to prove anything
    "days n", // half a word
    "",
    "...",
  ])("refuses %j", (quote) => {
    expect(findQuote(quote, passage)).toBeNull();
  });

  it("works in other scripts", () => {
    expect(findQuote("किराया 500 रुपये", "मासिक किराया 500 रुपये है")).toBe(
      "किराया 500 रुपये",
    );
  });
});

describe("checking numbers", () => {
  it.each([
    ["You must give 60 days.", "sixty days"],
    ["It is 1200.50.", "1,200.5"],
    ["It cost ₹1,00,000.", "100000 rupees"],
    ["It is due on 3/4/2026.", "3 April 2026"],
    ["It is free.", ""],
  ])("accepts %j from %j", (sentence, source) => {
    expect(numbersMatch(sentence, source)).toBe(true);
  });

  it.each([
    ["You must give 90 days.", "60 days"],
    ["It is 12.", "1,200"],
    ["It is 1.5.", "15"],
    ["The total is 30.", "10 and 20"],
  ])("refuses %j from %j", (sentence, source) => {
    expect(numbersMatch(sentence, source)).toBe(false);
  });
});
