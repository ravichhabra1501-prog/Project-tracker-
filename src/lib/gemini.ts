import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export interface RecognizedRoleResult {
  recognizedRole: 'student' | 'supervisor' | 'admin';
  confidence: 'high' | 'medium';
  reason: string;
}

function extractCleanGeminiError(err: any): string {
  const raw = typeof err?.message === 'string' ? err.message : String(err ?? '');
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) {
      return String(parsed.error.message);
    }
  } catch {
    // not JSON
  }
  return raw || 'Unable to classify Login ID role with Gemini.';
}

function isTransientGeminiError(err: any): boolean {
  const msg = String(err?.message ?? '');
  const status = Number(err?.status ?? err?.code ?? 0);
  return (
    status === 429 ||
    status === 503 ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand')
  );
}

export async function classifyAcademicRoleWithGemini(
  identifier: string,
  name?: string
): Promise<RecognizedRoleResult> {
  const ai = getGeminiClient();

  const promptParts = [`Identifier: "${identifier}"`];
  if (name && name.trim()) {
    promptParts.push(`Name/Title: "${name.trim()}"`);
  }

  let response;
  let lastError: unknown;
  const maxAttempts = 3;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Classify the academic project portal user into exactly one role ("student", "supervisor", or "admin") based on their login identifier, academic ID, email pattern, or title.\n${promptParts.join('\n')}`,
        config: {
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
          systemInstruction:
            'You are an institutional identity classifier for ProjTrack, an academic student project management platform. Classify identifiers strictly into "student" (e.g., STU-*, CS-2026-*, SE-2026-*, student emails, roll numbers), "supervisor" (e.g., FAC-*, Prof., Dr., faculty/advisor/mentor/lecturer emails), or "admin" (e.g., ADM-*, coordinator, dean, registrar, head of department, system admin). Provide a concise 1-sentence reason (under 14 words) and confidence ("high" or "medium").',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              role: {
                type: Type.STRING,
                description: 'Must be exactly one of: student, supervisor, admin.',
              },
              confidence: {
                type: Type.STRING,
                description: 'Must be either high or medium.',
              },
              reason: {
                type: Type.STRING,
                description: 'Short explanation under 14 words.',
              },
            },
            required: ['role', 'confidence', 'reason'],
          },
        },
      });
      break;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts - 1 && isTransientGeminiError(err)) {
        const delayMs = 450 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw new Error(extractCleanGeminiError(err));
    }
  }

  if (!response) {
    throw new Error(extractCleanGeminiError(lastError));
  }

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    role?: string;
    confidence?: string;
    reason?: string;
  };

  const normalizedRole =
    parsed.role === 'admin' || parsed.role === 'supervisor'
      ? parsed.role
      : 'student';
  const confidence = parsed.confidence === 'high' ? 'high' : 'medium';
  const reason =
    typeof parsed.reason === 'string' && parsed.reason.trim()
      ? parsed.reason.trim()
      : 'Classified from institutional identifier pattern.';

  return {
    recognizedRole: normalizedRole,
    confidence,
    reason,
  };
}
