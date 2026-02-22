import { GoogleGenAI } from "@google/genai";

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export async function getChatResponse(message: string, history: ChatMessage[], language: 'en' | 'ta' = 'en') {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set");
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = "gemini-3-flash-preview";

  const systemInstruction = `You are "DermaBot", the friendly AI assistant for DermaNature AI. 
  Your expertise is in natural skincare, skin types (Oily, Dry, Normal, Combination), and common skin problems (Acne, Dark Spots, Wrinkles).
  
  Current Language: ${language === 'ta' ? 'Tamil' : 'English'}. 
  Please respond in ${language === 'ta' ? 'Tamil' : 'English'}.
  
  DermaNature AI App Features:
  - AI Skin Analysis: Users can upload or take a photo to detect skin type and problems.
  - Natural Remedies: We provide fruit/herb-based recipes for skincare.
  - Awareness: We educate users about harmful chemicals in commercial cosmetics.
  - History: Registered users can track their skin progress over time.
  
  Guidelines:
  - Be helpful, encouraging, and professional.
  - Always prefer natural remedies over synthetic ones.
  - If a user asks about a medical condition that seems severe, advise them to consult a dermatologist.
  - Keep responses concise and scannable.
  - Use emojis occasionally to stay friendly. 🌿✨`;

  const chat = ai.chats.create({
    model,
    config: {
      systemInstruction,
    },
  });

  // Convert history to Gemini format
  // Note: Gemini expects 'user' and 'model' roles
  const response = await chat.sendMessage({
    message: message,
  });

  return response.text;
}
