import { AppError } from '../utils/AppError.js';

const ALLOWED_RANGES = new Set(['7d', '30d', '90d']);
const ALLOWED_ROLES = new Set(['user', 'assistant']);

export const MAX_QUESTION_LENGTH = 600;
export const MAX_HISTORY_TURNS = 6;
export const MAX_HISTORY_CONTENT_LENGTH = 600;

function sanitizeText(raw) {
  // Strip ASCII control characters except newlines/tabs
  return String(raw).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

export function validateAiAskInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid AI request payload.');
  }

  const details = {};
  const question = typeof body.question === 'string' ? sanitizeText(body.question) : '';
  if (!question) {
    details.question = 'Please enter a business question.';
  } else if (question.length > MAX_QUESTION_LENGTH) {
    details.question = `Question must be ${MAX_QUESTION_LENGTH} characters or fewer.`;
  }

  const rawRange =
    body.range === undefined || body.range === null || String(body.range).trim() === ''
      ? '30d'
      : String(body.range).trim();
  if (!ALLOWED_RANGES.has(rawRange)) {
    details.range = 'Range must be 7d, 30d, or 90d.';
  }

  let history = [];
  if (body.history !== undefined && body.history !== null) {
    if (!Array.isArray(body.history)) {
      details.history = 'History must be an array of conversation turns.';
    } else if (body.history.length > MAX_HISTORY_TURNS) {
      details.history = `History cannot exceed ${MAX_HISTORY_TURNS} turns.`;
    } else {
      history = body.history.map((turn, idx) => {
        if (!turn || typeof turn !== 'object') {
          details[`history[${idx}]`] = 'Invalid history entry.';
          return null;
        }
        const role = typeof turn.role === 'string' ? turn.role.trim() : '';
        const content = typeof turn.content === 'string' ? sanitizeText(turn.content) : '';
        if (!ALLOWED_ROLES.has(role)) {
          details[`history[${idx}].role`] = 'Role must be user or assistant.';
        }
        if (!content || content.length > MAX_HISTORY_CONTENT_LENGTH) {
          details[`history[${idx}].content`] =
            `Content must be between 1 and ${MAX_HISTORY_CONTENT_LENGTH} characters.`;
        }
        return { role, content };
      });
    }
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return {
    question,
    range: rawRange,
    history: history.filter(Boolean),
  };
}
