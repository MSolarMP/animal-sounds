/** 'any' or a kind of animal. The server decides which kinds there are. */
export type AnimalGroup = string;

export type AnimalType = { id: AnimalGroup; label: string };

export type Match = {
  scientificName: string;
  commonName: string;
  /** Whether the species is known around the user. Null without a location. */
  expectedHere: boolean | null;
  /** Which of the calls it was heard in. Missing in results from before calls were kept on the phone. */
  call?: string;
};

export type GroupResult = {
  /** How sure the server is about the first match. */
  confidence: 'strong' | 'likely' | 'possible' | 'none';
  matches: Match[];
};

export type Identification = {
  id: string;
  modelVersion?: string;
  /** Every group is ranked at once, so the user can switch without recording again. */
  results: Partial<Record<AnimalGroup, GroupResult>>;
  /** Sounds that aren't animals, such as "Human" or "Engine". */
  otherSounds: string[];
};

/** The server's answer, with the isolated calls as base64 MP3 files. */
export type IdentifyResponse = Identification & { calls: Record<string, string> };

export type SavedIdentification = Identification & { createdAt: number; group: AnimalGroup };

export type SpeciesInfo = {
  scientificName: string;
  commonName: string | null;
  summary: string | null;
  photoUrl: string | null;
  photoCredit: string | null;
  family: string | null;
  order: string | null;
  conservationStatus: string | null;
  sightings: number | null;
  wikipediaUrl: string | null;
};
