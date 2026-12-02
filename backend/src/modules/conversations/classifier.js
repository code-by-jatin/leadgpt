export function classifyReply(text = '') {
  const body = String(text).toLowerCase();
  if (/out of office|automatic reply|auto.?reply|on leave|vacation/.test(body)) return 'OOO_AUTOMATED';
  if (/not interested|no thanks|unsubscribe|remove me|not a fit/.test(body)) return 'NOT_INTERESTED';
  if (/interested|let'?s talk|schedule|book a time|send more|sounds good|tell me more/.test(body)) return 'INTERESTED';
  return 'OTHER';
}
