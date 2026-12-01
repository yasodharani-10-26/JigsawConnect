import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { topic, count, difficulty = "Medium" } = req.body;
    const questionCount = Number(count);

    if (!topic || typeof topic !== "string" || !topic.trim()) {
      return res.status(400).json({ error: "Missing or invalid parameter: topic" });
    }

    if (!Number.isInteger(questionCount) || questionCount < 1 || questionCount > 20) {
      return res.status(400).json({ error: "Parameter 'count' must be an integer between 1 and 20" });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "Server Configuration Error: GEMINI_API_KEY is missing." });
    }

    const ai = new GoogleGenerativeAI(apiKey);

    const model = ai.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.4,
        responseSchema: {
          type: SchemaType.ARRAY,
          description: `Exactly ${questionCount} real, topic-specific multiple-choice quiz questions.`,
          items: {
            type: SchemaType.OBJECT,
            properties: {
              question: {
                type: SchemaType.STRING,
                description: "Specific, substantive question testing real knowledge of the topic (no generic 'key concept #1' placeholders)."
              },
              options: {
                type: SchemaType.ARRAY,
                items: { type: SchemaType.STRING },
                minItems: 4,
                maxItems: 4,
                description: "Exactly 4 plausible, distinct answer choices."
              },
              correctAnswer: {
                type: SchemaType.STRING,
                description: "Exact string matching one of the 4 items in options."
              }
            },
            required: ["question", "options", "correctAnswer"]
          }
        }
      },
      systemInstruction:
        "You are a technical and academic assessment writer. Generate accurate, specific, real-world multiple-choice questions strictly about the requested topic. Never output placeholder or meta-questions about 'key concepts'."
    });

    const prompt = `Generate exactly ${questionCount} ${difficulty}-level multiple-choice questions strictly about "${topic.trim()}".
Test real concepts, syntax, behavior, trade-offs, or practical usage specific to "${topic.trim()}".
Make sure all 4 options are realistic and only one is unambiguously correct.`;

    const result = await model.generateContent(prompt);
    const rawText = result.response.text()?.trim();

    if (!rawText) {
      return res.status(500).json({ error: "Empty response from Gemini." });
    }

    const quizQuestions = JSON.parse(rawText);

    if (!Array.isArray(quizQuestions) || quizQuestions.length === 0) {
      return res.status(500).json({ error: "Invalid quiz format returned by model." });
    }

    // Ensure correctAnswer matches one of the options cleanly
    const normalizedQuestions = quizQuestions.map((q) => {
      const exactMatch = q.options.find((opt) => opt === q.correctAnswer);
      const trimmedMatch = q.options.find(
        (opt) => opt.trim().toLowerCase() === String(q.correctAnswer).trim().toLowerCase()
      );
      return {
        question: q.question,
        options: q.options,
        correctAnswer: exactMatch || trimmedMatch || q.options[0]
      };
    });

    return res.status(200).json(normalizedQuestions);
  } catch (error) {
    console.error("Quiz Generation Error:", error);
    return res.status(500).json({ error: `Internal Server Error: ${error.message}` });
  }
}
