export interface CampaignTargets {
  brandProfileId: string;
  targetNiches: string[];
  targetCities: string[];
  /** Creadores con una cotización abierta en la campaña. */
  quotedCreatorIds: string[];
}

/** Puerto de salida hacia el slice quotes (lo cablea compose.ts con su API pública). */
export interface CampaignTargetsReader {
  read(campaignId: string): Promise<CampaignTargets | null>;
}
