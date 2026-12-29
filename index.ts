import { generateText } from 'ai';

if (!process.env.AI_GATEWAY_API_KEY) {
  throw new Error(
    'Missing AI_GATEWAY_API_KEY. Add it to .env.local locally, then run: npm run ai:example',
  );
}

const { text } = await generateText({
  model: 'google/gemini-2.5-flash-lite',
  prompt:
    'Invent a new holiday and describe its traditions. Give it a memorable name, explain what it celebrates, and describe three distinctive traditions.',
});

if (!text.trim()) {
  throw new Error('The AI Gateway request completed without returning text.');
}

console.log(text);
