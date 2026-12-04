export const BAYSIGHT_URL = 'https://www.bay-sight.com';
export const PITCH_SIGNOFF = 'Ruben — Founder, BaySight';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MISSING_EMAIL_BADGE = 'Missing Real Email — Enter Verified Contact to Send';
export const UNVERIFIED_EMAIL_BADGE =
  'Unverified AI placeholder — Enter Verified Contact to Send';

export interface RealLeadInput {
  companyName: string;
  contactName: string;
  email: string;
  notes: string;
}

export function finalizeBaySightPitch(body: string): string {
  let text = body.trim();
  if (!text.includes(BAYSIGHT_URL)) {
    text = `${text}\n\n${BAYSIGHT_URL}`;
  }
  if (!text.includes(PITCH_SIGNOFF)) {
    text = text
      .replace(/\n*(Best|Thanks|Regards|Sincerely),?\s*\nBaySight Ops Team\s*$/i, '')
      .trim();
    text = `${text}\n\n${PITCH_SIGNOFF}`;
  }
  return text;
}

export function isEmailShape(value: string): boolean {
  return EMAIL_SHAPE.test(value.trim());
}

export function leadSendBlockReason(
  lead: { contact_email?: string | null; is_verified_contact?: boolean | null },
  emailOverride?: string
): string | null {
  const email = (emailOverride ?? lead.contact_email ?? '').trim();
  if (!email || !isEmailShape(email)) return MISSING_EMAIL_BADGE;
  if (lead.is_verified_contact !== true) return UNVERIFIED_EMAIL_BADGE;
  return null;
}

export function parseBulkLeadLines(text: string): {
  leads: RealLeadInput[];
  errors: string[];
} {
  const leads: RealLeadInput[] = [];
  const errors: string[] = [];
  const lines = text.split(/\r?\n/);
  let seen = 0;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    seen += 1;
    const parts = line.split(/[,\t]/).map((part) => part.trim()).filter(Boolean);
    if (parts.length < 3) {
      errors.push(`Line ${seen}: use Company, Contact Name, Email.`);
      continue;
    }
    const email = parts[2];
    if (!isEmailShape(email)) {
      errors.push(`Line ${seen}: "${email}" is not a valid email.`);
      continue;
    }
    leads.push({
      companyName: parts[0],
      contactName: parts[1],
      email,
      notes: parts.slice(3).join(', '),
    });
  }

  return { leads, errors };
}

export function collectRealLeads(
  single: RealLeadInput,
  bulkText: string
): { leads: RealLeadInput[]; errors: string[] } {
  const bulk = parseBulkLeadLines(bulkText);
  const errors = [...bulk.errors];
  const leads = [...bulk.leads];
  const hasSingle = Boolean(
    single.companyName.trim() ||
      single.contactName.trim() ||
      single.email.trim() ||
      single.notes.trim()
  );

  if (hasSingle) {
    if (
      !single.companyName.trim() ||
      !single.contactName.trim() ||
      !isEmailShape(single.email)
    ) {
      errors.push('Enter Company Name, Contact Name, and a valid Verified Email.');
    } else {
      leads.unshift({
        companyName: single.companyName.trim(),
        contactName: single.contactName.trim(),
        email: single.email.trim(),
        notes: single.notes.trim(),
      });
    }
  }

  if (errors.length > 0) {
    return { leads: [], errors };
  }

  const seen = new Set<string>();
  const unique: RealLeadInput[] = [];
  for (const lead of leads) {
    const key = lead.email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(lead);
  }

  if (unique.length === 0) {
    return {
      leads: [],
      errors: [
        'Add a company, contact, and verified email, or paste Company, Contact Name, Email lines.',
      ],
    };
  }
  if (unique.length > 20) {
    return { leads: [], errors: ['Paste at most 20 real leads at a time.'] };
  }
  return { leads: unique, errors: [] };
}
