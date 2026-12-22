export interface JobPost {
  id: string;
  source: string;
  title: string;
  body: string;
  url: string;
  createdAt: Date;
  matchedKeywords?: string[];
}