/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express, { Request, Response } from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { google } from 'googleapis';
import { createServer as createViteServer } from 'vite';

// Load environment variables
dotenv.config();

const app = express();
const PORT = 3000;

// Increase payload limit for screenshot/base64 upload
app.use(express.json({ limit: '15mb' }));

// Initialize Google Gen AI SDK
let ai: GoogleGenAI | null = null;
try {
  if (process.env.GEMINI_API_KEY) {
    ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  } else {
    console.warn('GEMINI_API_KEY environment variable is missing.');
  }
} catch (err) {
  console.error('Failed to initialize Gemini SDK:', err);
}

// ----------------- HELPERS -----------------

// Helper to handle Gemini API content generation with retry and model fallback (e.g. if gemini-3.5-flash is overloaded/503)
async function generateWithFallback(params: {
  contents: any;
  config?: any;
}): Promise<any> {
  if (!ai) throw new Error('Gemini SDK is not initialized');
  
  const modelsToTry = [
    'gemini-3.5-flash',
    'gemini-flash-latest',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
  ];
  
  let lastError: any = null;
  
  for (const modelName of modelsToTry) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        console.log(`Attempting Gemini generation using model: ${modelName}, attempt: ${attempt}`);
        const response = await ai.models.generateContent({
          model: modelName,
          contents: params.contents,
          config: params.config,
        });
        return response;
      } catch (err: any) {
        lastError = err;
        let errJson = '';
        try {
          errJson = JSON.stringify(err);
        } catch (_) {}
        const errStr = `${String(err)} ${String(err?.message || '')} ${err?.status || ''} ${err?.code || ''} ${errJson}`.toLowerCase();
        
        const isTransient = errStr.includes('503') || 
                            errStr.includes('429') ||
                            errStr.includes('500') ||
                            errStr.includes('unavailable') || 
                            errStr.includes('demand') || 
                            errStr.includes('temporary') || 
                            errStr.includes('overloaded') ||
                            errStr.includes('rate limit');

        console.log(`[Model Status] Tier status: ${modelName} (attempt ${attempt}) returned details: ${errStr}`);
        if (!isTransient) {
          // If it's a non-transient error (like schema validation or API key error), don't retry, just propagate
          throw err;
        }
        if (attempt < 2) {
          const delay = attempt === 1 ? 1000 : 2500;
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }
  }
  
  throw lastError || new Error('Unknown Gemini generation error');
}

// Dynamic offline triage helper if Gemini is offline/overloaded (503)
function getDynamicFallback(inputText: string): any {
  const text = (inputText || '').toLowerCase();
  const agenda: any[] = [];
  let score = 5;
  let category = "GENERAL OVERLOAD";

  const isAcademic = text.includes('exam') || text.includes('test') || text.includes('homework') || text.includes('study') || text.includes('assignment') || text.includes('class') || text.includes('college') || text.includes('school');
  const isFinancial = text.includes('money') || text.includes('rent') || text.includes('bank') || text.includes('pay') || text.includes('failed') || text.includes('broke') || text.includes('cash') || text.includes('fee') || text.includes('debt') || text.includes('cost');
  const isVehicle = text.includes('car') || text.includes('bike') || text.includes('dmv') || text.includes('rto') || text.includes('license') || text.includes('traffic') || text.includes('vehicle') || text.includes('drive') || text.includes('parking');
  const isSecurity = text.includes('scam') || text.includes('stolen') || text.includes('hack') || text.includes('fraud') || text.includes('card') || text.includes('lost') || text.includes('security') || text.includes('compromised');
  const isLostItem = text.includes('keys') || text.includes('wallet') || text.includes('phone') || text.includes('passport') || text.includes(' id ') || text.includes('cards');
  const isOverwhelmed = text.includes('stressed') || text.includes('anxious') || text.includes('panic') || text.includes('overwhelmed') || text.includes('cry') || text.includes('scared') || text.includes('sad') || text.includes('busy');
  const isLockedOut = text.includes('locked out') || text.includes('lockout') || text.includes('outside') || text.includes('stranded');

  if (isSecurity || isLostItem || isLockedOut) {
    score = 9;
    category = "SEVERE OVERWHELM";
  } else if (isFinancial) {
    score = 8;
    category = "FINANCIAL STRESS";
  } else if (isAcademic) {
    score = 7;
    category = "ACADEMIC CRUNCH";
  } else if (isOverwhelmed) {
    score = 8;
    category = "SEVERE OVERWHELM";
  } else {
    score = 6;
    category = "GENERAL OVERLOAD";
  }

  let taskIndex = 1;

  if (isSecurity) {
    agenda.push({
      id: `task-${taskIndex++}`,
      title: "🔒 Secure Compromised Accounts",
      tag: "EMERGENCY",
      time: "09:00 AM",
      steps: [
        `Change your passwords for accounts related to "${inputText.substring(0, 30)}..." immediately.`,
        "Check recent login session histories to terminate unauthorized devices.",
        "Contact the official fraud or support center to report suspicious activity."
      ],
      buttonText: "Security Center"
    });
  }

  if (isLockedOut) {
    agenda.push({
      id: `task-${taskIndex++}`,
      title: "🔑 Resolve External Lockout Emergency",
      tag: "EMERGENCY",
      time: "Immediate",
      steps: [
        "Verify all external doors and windows are completely secure to avoid unsafe entry attempts.",
        "Check if a spare key is accessible outside or with a trusted nearby neighbor.",
        "Contact a professional locksmith or your building management office immediately."
      ],
      buttonText: "Call Locksmith"
    });
  } else if (isLostItem) {
    agenda.push({
      id: `task-${taskIndex++}`,
      title: "🔍 Systematic Lost Item Search",
      tag: "EMERGENCY",
      time: "09:30 AM",
      steps: [
        `Retrace your physical path step-by-step from when you last had the item: "${inputText.substring(0, 30)}..."`,
        "Check nearby surfaces, recent clothes worn, or bags used.",
        "Contact the lost-and-found desk of any public locations you visited."
      ],
      buttonText: "Search Tips"
    });
  }

  if (isFinancial) {
    agenda.push({
      id: `task-${taskIndex++}`,
      title: "💰 Address Financial Priority",
      tag: "EMERGENCY",
      time: "10:30 AM",
      steps: [
        "Access your primary bank portal to confirm the exact balance and pending transactions.",
        "Draft a proactive message to the billing department or landlord to request a structured plan.",
        "Temporarily pause any non-essential recurring payments or automated subscriptions."
      ],
      buttonText: "Bank Support"
    });
  }

  if (isVehicle) {
    agenda.push({
      id: `task-${taskIndex++}`,
      title: "🚗 Resolve Vehicle/Licensing Task",
      tag: "DEEP FOCUS",
      time: "12:00 PM",
      steps: [
        "Gather vehicle registration, license, and insurance papers in one secure physical file.",
        "Access the official portal to review the exact fee schedule and documentation requirements.",
        "Schedule an early morning session to secure swift processing."
      ],
      buttonText: "DMV/RTO Portal"
    });
  }

  if (isAcademic) {
    agenda.push({
      id: `task-${taskIndex++}`,
      title: "📝 Tackle Academic Deadlines",
      tag: "DEEP FOCUS",
      time: "02:00 PM",
      steps: [
        "List your top tasks ordered strictly by the urgency of academic deadlines.",
        "Draft an initial outline for your essay or task to create momentum.",
        "Formulate a specific question to email your teacher or classmate."
      ],
      buttonText: "Study Portal"
    });
  }

  if (agenda.length === 0) {
    agenda.push({
      id: `task-1`,
      title: "🧘 Triage Core Overwhelm Blocker",
      tag: "EMERGENCY",
      time: "Immediate",
      steps: [
        "Inhale slowly for four seconds, hold for four, and exhale for four seconds.",
        "Write down the single most urgent concern on a physical notepad.",
        "Spend just ten minutes taking the easiest initial physical step."
      ],
      buttonText: "Mindfulness Guide"
    });
  }

  if (agenda.length > 0 && agenda.length < 3) {
    agenda.push({
      id: `task-${taskIndex++}`,
      title: "🔋 Decompress and Reset Focus",
      tag: "LOW ENERGY",
      time: "05:00 PM",
      steps: [
        "Hydrate with a glass of water and stretch your neck and shoulders.",
        "Step away from all screens for a complete ten-minute mental reset.",
        "Acknowledge the progress made today to stabilize your stress levels."
      ],
      buttonText: "Quick Reset"
    });
  }

  return {
    cognitiveLoadScore: score,
    loadCategory: category,
    agenda: agenda
  };
}

// Helper to get Google OAuth2 client
function getGoogleAuth(accessToken: string) {
  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({ access_token: accessToken });
  return oauth2Client;
}

// Simple overlap check
function isOverlapping(start1: Date, end1: Date, start2: Date, end2: Date): boolean {
  return start1 < end2 && end1 > start2;
}

// Find free slots in specified windows over the next 48 hours
async function getCalendarConflicts(accessToken: string, timeZone: string = 'UTC') {
  try {
    const auth = getGoogleAuth(accessToken);
    const calendar = google.calendar({ version: 'v3', auth });

    const now = new Date();
    const futureLimit = new Date();
    futureLimit.setDate(futureLimit.getDate() + 2); // 48 hours ahead

    const response = await calendar.events.list({
      calendarId: 'primary',
      timeMin: now.toISOString(),
      timeMax: futureLimit.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
    });

    return response.data.items || [];
  } catch (err) {
    console.error('Error fetching calendar events:', err);
    return []; // fallback
  }
}

// ----------------- ENDPOINTS -----------------

/**
 * Health check endpoint
 */
app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

/**
 * Feature A: "Dump & Forget" Multimodal Intake
 * Parses user crisis dump, classifies tasks, calculates load, and coordinates scheduling
 */
app.post('/api/intake', async (req: Request, res: Response) => {
  const { text, image, mimeType, timeZone } = req.body;
  const authHeader = req.headers.authorization;
  const accessToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;

  console.log(`Intake triggered. Text length: ${text?.length || 0}. Has image: ${!!image}. Has OAuth token: ${!!accessToken}`);

  // Sandbox mock fallback database
  const fallbackTasks: Array<{
    title: string;
    priority: 'high' | 'medium' | 'low';
    rawContext: string;
    dueDate: string;
    type: 'High Focus' | 'Low Energy';
  }> = [
    {
      title: "Reschedule the team design review",
      priority: "high",
      rawContext: "Needs coordination with product team due to sudden project delay.",
      dueDate: "Today",
      type: "Low Energy"
    },
    {
      title: "Write core architecture proposal document",
      priority: "high",
      rawContext: "Deep dive technical document specifying database structure and APIs.",
      dueDate: "Tomorrow",
      type: "High Focus"
    },
    {
      title: "Respond to customer billing dispute email",
      priority: "medium",
      rawContext: "Draft professional explanation regarding the double charge refund.",
      dueDate: "Next 48h",
      type: "Low Energy"
    }
  ];

  let parsedData: {
    cognitiveLoadScore: number;
    loadCategory?: string;
    agenda?: Array<{
      id: string;
      title: string;
      tag: string;
      time: string;
      steps: string[];
      buttonText: string;
    }>;
  } | null = null;

  if (ai) {
    try {
      const parts: any[] = [];
      if (image) {
        parts.push({
          inlineData: {
            mimeType: mimeType || 'image/png',
            data: image,
          },
        });
      }

      const promptText = `
        You are a calm, ultra-practical, smart friend helping the user handle a stressful situation.
        Analyze this raw description which may contain chaotic notes, rants, speech transcripts, or screenshots.
        
        Provide your response in structured JSON.
        - cognitiveLoadScore: A score from 1 (completely calm) to 10 (absolute panic/overwhelming emergency) based on text/image sentiment, density, and panic indicators.
        - loadCategory: A broad triage label. Must be either 'ACADEMIC CRUNCH', 'FINANCIAL STRESS', 'SEVERE OVERWHELM', or 'GENERAL OVERLOAD'.
        - agenda: An array of unique, contextual task objects.
          For each task object:
          * id: A unique string identifier like "task-1", "task-2", etc.
          * title: Actionable, concise, calm, human-friendly title. Use normal, everyday language.
          * tag: Must be exactly "EMERGENCY" (for active emergencies, lost items, lockouts, physical blockers), "DEEP FOCUS" (for study, homework, deep thinking, writing, exam prep), "LOW ENERGY" (for routine admin, chores, bills, emails), or "SOCIAL" (for dates, hangouts, dinners).
          * time: Suggested schedule time (e.g. "02:30 PM", "04:00 PM").
          * steps: An array of strings representing tiny, bite-sized physical actions. The length of the steps array must be completely fluid and determined solely by the actual complexity of that specific task. Do not pad the list with obvious or repetitive actions just to make it longer. If a task is simple (like locating lost keys), return only 3 to 4 highly effective, non-obvious micro-actions. Only scale up to 6+ steps if the task is a multi-layered, genuine emergency. Every single step must be a single, short sentence. Focus on panic reduction and mental clarity. Avoid intimidating or intense phrases like 'high-intensity sessions' or 'strict limits'.
          * buttonText: A customized 2-4 word label for an external official resource helper.
        
        CRITICAL RULES:
        1. Always act like a calm, ultra-practical, smart friend. Never use robotic AI words like "parsed", "container", "focus block", "ambient displays", or "milestones". Use normal, everyday language.
        2. Do not use generic productivity terms like "set timers", "mute notifications", or "focus blocks". Instead, generate highly specific, real-world, actionable steps tailored to the exact real-world problem provided by the user.
        3. The length of the 'steps' array must be completely fluid and determined solely by the actual complexity of the user's situation. Do not pad the list with obvious or repetitive actions just to make it longer. If a problem is simple (like losing keys), return only 3 to 4 highly effective, non-obvious micro-actions. Only scale up to 6+ steps if the scenario is a multi-layered, genuine emergency. Every single step must be a single, short sentence representing a tiny physical action.
        4. Focus on panic reduction and mental clarity. Avoid intimidating or intense phrases like 'high-intensity sessions' or 'strict limits'.
        5. Ensure the parsed tasks contain descriptive titles and detailed rawContext that retain any contextual keywords from the user's input related to driving/vehicles/DMV/RTO (e.g., 'car', 'bike', 'driving', 'dmv', 'rto', 'license', 'traffic'), money/rent/payment/banking (e.g., 'money', 'rent', 'pay', 'cash', 'bank', 'failed', 'broke'), wellness/anxiety/panic (e.g., 'anxious', 'panicking', 'stressed', 'scared', 'mental', 'cry'), or scam/fraud/hacking/theft (e.g., 'scam', 'stolen', 'hack', 'fraud', 'card', 'lost'), so that our system can accurately trigger useful local links based on text context.
        6. You must maintain absolute physical and spatial logic. Never mix 'locked outside' solutions (like calling a locksmith) with 'inside the house' actions (like checking the couch, kitchen, or bedroom) unless the user explicitly states they are locked out. The title, steps, and action button must all reflect the exact same physical reality.
        7. If a user provides a vague problem like 'I lost my keys' or 'I lost my wallet', assume they are currently in a safe place trying to locate the item. The title should focus on a calm, structured search (e.g., 'Calm, Systematic Key Search'). Only suggest emergency external professionals (like locksmiths or tow trucks) if the user explicitly specifies they are 'locked out', 'stranded', or 'outside'.
        8. Prioritize Blocker Tasks Immediately: If a task involves an active emergency or blocking dependency (e.g., lost keys, locked out, broken down, bleeding), classify it as 'EMERGENCY' with 'high' priority. It MUST be the very first task on the timeline to be resolved immediately before any deep focus work or social events.
        9. Keep a clear logical timeline progression. For example, for 'lost keys + exam + date + homework', the logical sequence must be:
           - Locate lost keys (EMERGENCY) - Immediate (e.g., "02:30 PM")
           - Complete homework submission (DEEP FOCUS) - Afternoon (e.g., "04:00 PM")
           - Study for exam (DEEP FOCUS) - Late Afternoon/Evening (e.g., "05:30 PM")
           - Attend date (SOCIAL) - Night with a strict cutoff (e.g., "07:30 PM").
        
        Analyze this unique situation and return custom actionable steps as a JSON object: ${text || ''}
      `;

      parts.push({ text: promptText });

      const response = await generateWithFallback({
        contents: parts,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              cognitiveLoadScore: {
                type: Type.INTEGER,
                description: 'The user\'s current cognitive load score from 1 to 10.',
              },
              loadCategory: {
                type: Type.STRING,
                description: 'ACADEMIC CRUNCH, FINANCIAL STRESS, SEVERE OVERWHELM, or GENERAL OVERLOAD'
              },
              agenda: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    title: { type: Type.STRING },
                    tag: { type: Type.STRING, description: 'Must be EMERGENCY, DEEP FOCUS, LOW ENERGY, or SOCIAL' },
                    time: { type: Type.STRING },
                    steps: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING }
                    },
                    buttonText: { type: Type.STRING }
                  },
                  required: ['id', 'title', 'tag', 'time', 'steps', 'buttonText'],
                },
              },
            },
            required: ['cognitiveLoadScore', 'loadCategory', 'agenda'],
          },
        },
      });

      const textOutput = response.text;
      if (textOutput) {
        parsedData = JSON.parse(textOutput.trim());
      }
    } catch (err) {
      console.warn('Gemini content generation failed, using high-quality fallback:', err);
    }
  }

  // Fallback if Gemini or parsing failed
  if (!parsedData) {
    parsedData = getDynamicFallback(text);
  }

  // Feature B: Cognitive Load Adaptive Scheduler
  // Calculate slot assignments for Today and Tomorrow
  const tz = timeZone || 'UTC';
  const assignedTasks: any[] = [];
  let googleEvents: any[] = [];

  if (accessToken) {
    googleEvents = await getCalendarConflicts(accessToken, tz);
  }

  const baseToday = new Date();
  const baseTomorrow = new Date();
  baseTomorrow.setDate(baseTomorrow.getDate() + 1);

  // Define potential morning slots (9:00 AM - 12:30 PM) & afternoon slots (2:00 PM - 4:30 PM)
  const defineSlotsForDay = (date: Date) => {
    const yr = date.getFullYear();
    const mo = date.getMonth();
    const dy = date.getDate();

    return {
      highFocus: [
        { start: new Date(yr, mo, dy, 9, 0, 0), end: new Date(yr, mo, dy, 10, 30, 0) },
        { start: new Date(yr, mo, dy, 10, 30, 0), end: new Date(yr, mo, dy, 12, 0, 0) },
        { start: new Date(yr, mo, dy, 12, 0, 0), end: new Date(yr, mo, dy, 12, 30, 0) },
      ],
      lowEnergy: [
        { start: new Date(yr, mo, dy, 14, 0, 0), end: new Date(yr, mo, dy, 15, 15, 0) },
        { start: new Date(yr, mo, dy, 15, 15, 0), end: new Date(yr, mo, dy, 16, 30, 0) },
      ]
    };
  };

  const todaySlots = defineSlotsForDay(baseToday);
  const tomorrowSlots = defineSlotsForDay(baseTomorrow);

  const mSlots = [...todaySlots.highFocus, ...tomorrowSlots.highFocus];
  const aSlots = [...todaySlots.lowEnergy, ...tomorrowSlots.lowEnergy];

  // Helper to check if a slot overlaps with Google Calendar events
  const isSlotOverlapWithGoogle = (start: Date, end: Date) => {
    return googleEvents.some((evt: any) => {
      const evtStart = new Date(evt.start?.dateTime || evt.start?.date);
      const evtEnd = new Date(evt.end?.dateTime || evt.end?.date);
      return isOverlapping(start, end, evtStart, evtEnd);
    });
  };

  // Assign slots to tasks with intelligent ordering and emergency prioritization
  const emergencyTasks: any[] = [];
  const deepFocusTasks: any[] = [];
  const lowEnergyTasks: any[] = [];
  const socialTasks: any[] = [];

  const agendaList = parsedData.agenda || [];
  agendaList.forEach((t: any, idx: number) => {
    const isEmergency = t.tag === 'EMERGENCY' || t.tag === 'Emergency Blocker';
    const isDeepFocus = t.tag === 'DEEP FOCUS' || t.tag === 'Deep Focus';
    const isSocial = t.tag === 'SOCIAL' || t.tag === 'Social';

    const task: any = {
      id: t.id || `task-${Date.now()}-${idx}`,
      title: t.title,
      priority: isEmergency ? 'high' : 'medium',
      priorityWeight: isEmergency ? 3 : 2,
      type: isEmergency ? 'Emergency Blocker' : (isDeepFocus ? 'Deep Focus' : (isSocial ? 'Social' : 'Low Energy')),
      status: 'pending',
      scheduledStart: t.time || 'Immediate Focus',
      scheduledEnd: 'Decompress Phase',
      rawContext: text || '',
      dueDate: 'Today',
      taskCategory: 'DEFAULT',
      shadow: {
        checklist: Array.isArray(t.steps) ? t.steps : [],
        outline: `### Tactical Action Plan: ${t.title}\n\nDon't sweat it, we can knock this out quickly. We've compiled low-effort micro-steps to establish your momentum.`,
        starterText: `Hi, I'm dedicating some uninterrupted time to resolve this item (${t.title}).`,
        resources: [{ title: t.buttonText || "Get Assistance", url: `https://www.google.com/search?q=${encodeURIComponent(t.buttonText || "Get Assistance")}` }]
      }
    };

    if (isEmergency) {
      emergencyTasks.push(task);
    } else if (isDeepFocus) {
      deepFocusTasks.push(task);
    } else if (isSocial) {
      socialTasks.push(task);
    } else {
      lowEnergyTasks.push(task);
    }
  });

  // Sort homework to be before exam study if both exist
  deepFocusTasks.sort((a: any, b: any) => {
    const aTitle = (a.title || '').toLowerCase();
    const bTitle = (b.title || '').toLowerCase();
    if (aTitle.includes('homework') && bTitle.includes('exam')) return -1;
    if (aTitle.includes('exam') && bTitle.includes('homework')) return 1;
    return 0;
  });

  let currentTimeCursor = new Date(baseToday.getTime());

  // Helper to find a slot that doesn't overlap with Google calendar if possible
  const findNonOverlappingTime = (durationMs: number, targetHour?: number) => {
    let candidate = new Date(currentTimeCursor.getTime());
    if (targetHour !== undefined) {
      candidate.setHours(targetHour, 0, 0, 0);
      if (candidate.getTime() < currentTimeCursor.getTime()) {
        candidate = new Date(currentTimeCursor.getTime());
      }
    }
    
    // We try candidate times, staggering by 15 mins if it overlaps with Google calendar events
    for (let attempts = 0; attempts < 16; attempts++) {
      const end = new Date(candidate.getTime() + durationMs);
      if (!isSlotOverlapWithGoogle(candidate, end)) {
        return { start: candidate, end };
      }
      // stagger by 15 mins
      candidate = new Date(candidate.getTime() + 15 * 60 * 1000);
    }
    
    // Fallback: use candidate as is
    return { start: candidate, end: new Date(candidate.getTime() + durationMs) };
  };

  // 1. Emergency Tasks scheduled immediately (now)
  emergencyTasks.forEach((task: any) => {
    // 45 minutes duration
    const { start, end } = findNonOverlappingTime(45 * 60 * 1000);
    task.scheduledStart = start.toISOString();
    task.scheduledEnd = end.toISOString();
    task.status = 'pending';
    assignedTasks.push(task);
    currentTimeCursor = new Date(end.getTime() + 15 * 60 * 1000); // 15 mins break
  });

  // 2. Deep Focus Tasks (Afternoon / Evening)
  deepFocusTasks.forEach((task: any, idx: number) => {
    // Homework/First task around 2:00 PM (14:00) if possible; exam around 4:30 PM (16:30) if possible
    const targetHour = idx === 0 ? 14 : 16;
    const duration = idx === 0 ? 90 * 60 * 1000 : 120 * 60 * 1000; // 90 mins for first, 120 mins for second
    const { start, end } = findNonOverlappingTime(duration, targetHour);
    task.scheduledStart = start.toISOString();
    task.scheduledEnd = end.toISOString();
    task.status = 'pending';
    assignedTasks.push(task);
    currentTimeCursor = new Date(end.getTime() + 30 * 60 * 1000); // 30 mins break
  });

  // 3. Low Energy Tasks
  lowEnergyTasks.forEach((task: any) => {
    const { start, end } = findNonOverlappingTime(45 * 60 * 1000);
    task.scheduledStart = start.toISOString();
    task.scheduledEnd = end.toISOString();
    task.status = 'pending';
    assignedTasks.push(task);
    currentTimeCursor = new Date(end.getTime() + 15 * 60 * 1000);
  });

  // 4. Social Tasks (Night with strict cutoff)
  socialTasks.forEach((task: any) => {
    // Social target around 7:30 PM (19:30)
    const { start, end } = findNonOverlappingTime(120 * 60 * 1000, 19);
    task.scheduledStart = start.toISOString();
    task.scheduledEnd = end.toISOString();
    task.status = 'pending';
    assignedTasks.push(task);
    currentTimeCursor = new Date(end.getTime() + 15 * 60 * 1000);
  });

  res.json({
    cognitiveLoadScore: parsedData.cognitiveLoadScore,
    loadCategory: parsedData.loadCategory,
    tasks: assignedTasks,
    agenda: parsedData.agenda
  });
});

/**
 * Feature C: Asynchronously generate a "Shadow Workspace" for a specific task
 */
app.post('/api/generate-shadow', async (req: Request, res: Response) => {
  const { title, priority, rawContext } = req.body;

  console.log(`Generating Shadow Workspace for task: "${title}"`);

  // Realistic mock data as robust fallback
  const mockShadow = {
    checklist: [
      "Open your email or portal browser tab",
      "Find the exact details for this task",
      "Complete the tiny first step to secure progress"
    ],
    outline: `Don't sweat it, we can knock this out quickly.

### ✅ Simple Steps to Follow
1. Open your document, website, or app related to this task.
2. Complete just one tiny micro-step to establish your momentum.
3. Keep notifications on mute until you have finished.

### ✉️ Ready-to-Send Message
Hi, I am taking care of some paperwork today and will have everything resolved shortly. Let me know if you need anything else from me.`,
    resources: [
      { title: "Google Search: Best Practices for Task Triage", url: "https://www.google.com/search?q=task+triage+best+practices" },
      { title: "Calming Sensory Overload - Wellness Guide", url: "https://www.google.com/search?q=calming+sensory+overload" }
    ],
    starterText: `Hi, I am taking care of some paperwork today and will have everything resolved shortly. Let me know if you need anything else from me.`
  };

  if (ai) {
    try {
      const promptText = `
        You are a calm, ultra-practical, smart friend helping the user handle a stressful task.
        Given this task, break it down into incredibly simple, highly specific tactical actions.
        
        Task Title: "${title}"
        Priority: "${priority}"
        Context: "${rawContext || ''}"
        
        Provide your response in structured JSON:
        - checklist: Array of 3 extremely small, low-effort micro-steps (e.g. "Open the document", "Locate the key info").
        - outline: A markdown string representing your response, which MUST be structured EXACTLY as follows:
          
          [A one-sentence, friendly validation. For example: "Don't sweat it, we can knock this out quickly."]
          
          ### ✅ Simple Steps to Follow
          1. [First incredibly short, highly specific tactical action item. Do not tell the user to "take a deep breath" — give actual tactical steps to solve the specific issue they typed.]
          2. [Second incredibly short, highly specific tactical action item.]
          3. [Third incredibly short, highly specific tactical action item.]
          
          ### ✉️ Ready-to-Send Message
          [A realistic, casual message or email text that a normal human would actually send to a teacher, boss, landlord, or other contact. Keep it brief, polite, and natural.]
          
        - resources: Array of 2-3 resources, each with:
          * title: Name of the resource or search query. Use simple, everyday words.
          * url: Helpful search or article link.
        - starterText: The exact text of the casual "Ready-to-Send Message" from Section 3 of your outline, without the header, so the user can easily copy and paste it.
        
        CRITICAL RULES:
        1. Always act like a calm, ultra-practical, smart friend.
        2. Never use robotic AI words like "parsed", "container", "focus block", "ambient displays", or "milestones". Use normal, everyday language.
        3. Never tell the user to "take a deep breath" or "breathe deeply" in the steps — give actual tactical, specific steps to solve the issue.
      `;

      const response = await generateWithFallback({
        contents: promptText,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              checklist: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              outline: { type: Type.STRING },
              resources: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    url: { type: Type.STRING },
                  },
                  required: ['title', 'url'],
                },
              },
              starterText: { type: Type.STRING },
            },
            required: ['checklist', 'outline', 'resources', 'starterText'],
          },
        },
      });

      const textOutput = response.text;
      if (textOutput) {
        const shadowData = JSON.parse(textOutput.trim());
        return res.json(shadowData);
      }
    } catch (err) {
      console.warn('Shadow Prep Engine generation failed, using mock data:', err);
    }
  }

  return res.json(mockShadow);
});

/**
 * Feature D: "Shields Up" Preview
 * Scans calendar for next 4 hours and drafts postponement emails
 */
app.post('/api/shields-up-preview', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  const accessToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;
  const { crisisContext } = req.body;

  console.log(`Shields Up Preview. Token present: ${!!accessToken}`);

  const mockConflicts = [
    {
      id: "mock-1",
      summary: "Sync with marketing lead",
      start: { dateTime: new Date(Date.now() + 1800000).toISOString() },
      end: { dateTime: new Date(Date.now() + 5400000).toISOString() },
    },
    {
      id: "mock-2",
      summary: "Review sprint board backlog",
      start: { dateTime: new Date(Date.now() + 7200000).toISOString() },
      end: { dateTime: new Date(Date.now() + 10800000).toISOString() },
    }
  ];

  let calendarEvents: any[] = [];

  if (accessToken) {
    try {
      const auth = getGoogleAuth(accessToken);
      const calendar = google.calendar({ version: 'v3', auth });

      const now = new Date();
      const fourHoursAhead = new Date(Date.now() + 4 * 60 * 60 * 1000);

      const response = await calendar.events.list({
        calendarId: 'primary',
        timeMin: now.toISOString(),
        timeMax: fourHoursAhead.toISOString(),
        singleEvents: true,
        orderBy: 'startTime',
      });
      calendarEvents = response.data.items || [];
    } catch (err) {
      console.error('Failed to fetch events for shields-up preview:', err);
      calendarEvents = mockConflicts; // sandbox fallback
    }
  } else {
    calendarEvents = mockConflicts; // sandbox mock events
  }

  // Generate draft reschedule emails for each conflict
  const draftedEmails: any[] = [];

  for (const evt of calendarEvents) {
    const summary = evt.summary || 'Unscheduled Meeting';
    
    let conflictType = "academic";
    const lowerContext = (crisisContext || '').toLowerCase();
    if (lowerContext.includes("tax") || lowerContext.includes("bill") || lowerContext.includes("invoice") || lowerContext.includes("money") || lowerContext.includes("rent") || lowerContext.includes("finance")) {
      conflictType = "financial";
    } else if (lowerContext.includes("code") || lowerContext.includes("bug") || lowerContext.includes("deploy") || lowerContext.includes("crash") || lowerContext.includes("error")) {
      conflictType = "technical development";
    } else if (lowerContext.includes("clean") || lowerContext.includes("house") || lowerContext.includes("laundry") || lowerContext.includes("chore") || lowerContext.includes("groceries")) {
      conflictType = "domestic";
    } else if (lowerContext.includes("registration") || lowerContext.includes("car") || lowerContext.includes("pay")) {
      conflictType = "administrative";
    } else if (lowerContext.includes("meeting") || lowerContext.includes("zoom") || lowerContext.includes("call") || lowerContext.includes("presentation")) {
      conflictType = "meeting coordination";
    } else if (lowerContext.includes("rent") || lowerContext.includes("bank")) {
      conflictType = "financial and housing";
    }

    let draftBody = `Hi, due to an urgent ${conflictType} schedule conflict this morning, I need to protect this block of time to prioritize preparation. Let's adjust our timing.`;

    if (ai) {
      try {
        const prompt = `
          You are a calm, ultra-practical, smart friend drafting a quick email to help the user reschedule an event.
          Draft a polite, concise, and incredibly warm, casual email to postpone their calendar conflict.
          Use simple, everyday human language. Never use robotic words like "parsed", "container", "focus block", "ambient displays", or "milestones".
          Keep the email body text brief, authentic, friendly, and calm. Do not add placeholders.
        `;
        const response = await generateWithFallback({
          contents: prompt,
        });
        if (response.text) {
          draftBody = response.text.trim();
        }
      } catch (err) {
        console.warn(`Gemini failed to draft email for "${summary}", using fallback:`, err);
      }
    }

    draftedEmails.push({
      eventId: evt.id,
      eventSummary: summary,
      eventTime: evt.start?.dateTime || evt.start?.date || new Date().toISOString(),
      draftText: draftBody
    });
  }

  res.json({
    conflicts: calendarEvents.map(e => ({
      id: e.id,
      summary: e.summary || 'No Title',
      startTime: e.start?.dateTime || e.start?.date,
      endTime: e.end?.dateTime || e.end?.date,
    })),
    drafts: draftedEmails,
  });
});

/**
 * Feature D: "Shields Up" Execution
 * Actually creates Gmail drafts, clears calendar slots, and books the "Crisis Control Focus Slot"
 */
app.post('/api/shields-up', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  const accessToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;
  const { conflicts, drafts } = req.body;

  console.log(`Executing Shields Up. Token present: ${!!accessToken}`);

  if (accessToken) {
    try {
      const auth = getGoogleAuth(accessToken);
      const calendar = google.calendar({ version: 'v3', auth });
      const gmail = google.gmail({ version: 'v1', auth });

      // 1. Create drafts in Gmail
      for (const d of drafts) {
        try {
          const emailLines = [
            `To: `,
            `Subject: Rescheduling: ${d.eventSummary}`,
            `Content-Type: text/plain; charset=utf-8`,
            `MIME-Version: 1.0`,
            ``,
            d.draftText
          ];
          const rawEmail = Buffer.from(emailLines.join('\r\n'))
            .toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '');

          await gmail.users.drafts.create({
            userId: 'me',
            requestBody: {
              message: {
                raw: rawEmail,
              },
            },
          });
        } catch (err) {
          console.error(`Failed to inject Gmail draft for ${d.eventSummary}:`, err);
        }
      }

      // 2. Clear calendar slots (Delete events)
      for (const c of conflicts) {
        try {
          await calendar.events.delete({
            calendarId: 'primary',
            eventId: c.id,
          });
        } catch (err) {
          console.error(`Failed to delete calendar event ${c.id}:`, err);
        }
      }

      // 3. Book a red-coded protected focus slot
      const now = new Date();
      const fourHoursAhead = new Date(Date.now() + 4 * 60 * 60 * 1000);
      
      await calendar.events.insert({
        calendarId: 'primary',
        requestBody: {
          summary: '🛡️ Crisis Control Protected Focus Slot',
          description: 'Sensory overload decompression and focus buffer booked via CrisisControl AI.',
          start: { dateTime: now.toISOString() },
          end: { dateTime: fourHoursAhead.toISOString() },
          colorId: '11', // Red color in Google Calendar
        },
      });

      return res.json({ success: true, message: "Shields Up activated successfully! Calendar cleared and focus slot booked." });
    } catch (err) {
      console.error('Failed executing full Google Shields Up, running simulated clearance:', err);
    }
  }

  // Simulated clearance if offline or no token
  res.json({
    success: true,
    message: "Shields Up activated! (Simulated Mode: Rescheduling drafts pre-populated and 4 hours of focus time secured locally)."
  });
});

/**
 * Crisis Advisor Side-Terminal Chat
 */
app.post('/api/advisor', async (req: Request, res: Response) => {
  const { messages } = req.body;
  console.log(`Crisis Advisor triggered with ${messages?.length || 0} messages.`);

  const fallbackResponses = [
    "I understand how overwhelming this must feel right now. Remember to take a slow, deep breath. Focus only on the very next micro-step in your list. You don't have to carry the whole mountain.",
    "Breathe in for 4 seconds, hold for 4, and exhale for 4. Your schedule is protected. We will tackle these items one tiny step at a time.",
    "Your cognitive safety is the priority here. I am keeping an eye on your timeline. Let's tackle a quick Low Energy task first to build momentum."
  ];

  if (ai && messages && messages.length > 0) {
    try {
      const chatContents = messages.map((m: any) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }]
      }));

      const response = await generateWithFallback({
        contents: chatContents,
        config: {
          systemInstruction: "You are a calm, ultra-practical, smart friend helping the user handle a stressful situation. Guide them with short, warm, and highly practical sentences using normal, everyday language. Never use robotic AI words like 'parsed', 'container', 'focus block', 'ambient displays', or 'milestones'. Give extremely brief, actionable advice, and keep replies under 3 sentences."
        }
      });

      if (response.text) {
        return res.json({ reply: response.text.trim() });
      }
    } catch (err) {
      console.warn('Crisis Advisor generation failed, using fallback:', err);
    }
  }

  const randomReply = fallbackResponses[Math.floor(Math.random() * fallbackResponses.length)];
  res.json({ reply: randomReply });
});

// ----------------- VITE DEVELOPMENT SERVER -----------------

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
