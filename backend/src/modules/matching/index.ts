// API pública del slice matching. Emite `MatchCreated`.
export type { MatchingApi } from './application/ports/in/matching-api';
export type { MatchRecord } from './domain/candidate';
export type { CampaignTargetsReader } from './application/ports/out/campaign-targets-reader';
export { createMatchingModule, type MatchingModule } from './matching.module';
