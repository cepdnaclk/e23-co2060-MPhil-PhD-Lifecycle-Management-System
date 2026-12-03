/** Bounded topic continuation; concrete new questions never inherit old intent. */
export function isReferentialFollowUp(question: string) {
  const value = question.trim().toLowerCase().replace(/[?.!]+$/, "").replace(/\s+/g, " ");
  return /^(?:please )?(?:continue|go on|tell me more|explain more|what next|what comes next|and then|what(?: is|'s) next|what(?: is|'s) the next step|what should i do next|what are the prerequisites|where do i find (?:it|that)|how do i (?:do that|start)|what does that mean|(?:can|could) you (?:explain (?:that|more)|repeat that|show (?:me )?the steps))$/.test(value);
}
