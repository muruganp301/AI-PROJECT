import { GoogleGenAI, Type, GenerateContentResponse } from "@google/genai";

export interface SkinAnalysisResult {
  skinType: string;
  problems: string[];
  confidence: number;
  explanation: string;
  suggestedRemedy: {
    name: string;
    ingredients: string;
    instructions: string;
  };
}

export async function analyzeSkinImage(base64Image: string): Promise<SkinAnalysisResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set");
  }
  const ai = new GoogleGenAI({ apiKey });
  const model = "gemini-3-flash-preview";
  
  const prompt = `Analyze this facial skin image. 
  1. Identify the skin type (Oily, Dry, Normal, Combination, Sensitive).
  2. Detect common skin problems (Acne, Dark Spots, Wrinkles, Redness, Dullness, None).
  3. Provide a natural remedy suggestion using fruits, vegetables, or herbs.
  4. Give a brief explanation of why this skin type/problem was identified.
  5. Provide a confidence score between 0 and 1.
  
  Return the result in JSON format.`;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Image.split(",")[1] || base64Image,
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          skinType: { type: Type.STRING },
          problems: { 
            type: Type.ARRAY,
            items: { type: Type.STRING }
          },
          confidence: { type: Type.NUMBER },
          explanation: { type: Type.STRING },
          suggestedRemedy: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              ingredients: { type: Type.STRING },
              instructions: { type: Type.STRING }
            },
            required: ["name", "ingredients", "instructions"]
          }
        },
        required: ["skinType", "problems", "confidence", "explanation", "suggestedRemedy"]
      }
    }
  });

  const result = JSON.parse(response.text || "{}");
  return result;
}
