import type { MetadataRoute } from 'next';

const BASE_URL = 'https://frontend-two-chi-cbbg7s5f68.vercel.app';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/login', '/register'],
        disallow: ['/dashboard', '/teacher', '/materials', '/quiz', '/planner', '/focus', '/flashcards', '/assistant', '/knowledge-graph'],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
