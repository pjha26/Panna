export const ACTIVITY_LIMIT = 240
export const activityFields = ['predict', 'test', 'explain'] as const
export type WorksheetActivity = Record<typeof activityFields[number], string>

export function normalizeActivity(value: unknown): WorksheetActivity | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const { predict, test, explain } = value as Partial<WorksheetActivity>
  const read = (step: unknown) => typeof step === 'string' ? step.trim() : ''
  const activity = { predict: read(predict), test: read(test), explain: read(explain) }
  if (activityFields.every(field => activity[field].length > 0 && activity[field].length <= ACTIVITY_LIMIT)) return activity
}
