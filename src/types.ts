export interface User {
  id: number;
  username: string;
  role: 'user' | 'admin';
}

export interface Remedy {
  id: number;
  skin_type: string;
  problem: string;
  remedy_name: string;
  description: string;
  ingredients: string;
  instructions: string;
}

export interface AnalysisHistory {
  id: number;
  user_id: number;
  skin_type: string;
  problems: string;
  remedy_name: string;
  confidence: number;
  image: string;
  created_at: string;
}
