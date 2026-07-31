import { defineCollection, z } from 'astro:content';

const projects = defineCollection({
  type: 'content',
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      blurb: z.string(),
      theme: z.string(),
      heroImage: image(),
      status: z.enum(['in-development', 'crowdfunding', 'released']),
      order: z.number(),
      kickstarterUrl: z.string().url().optional(),
      itchUrl: z.string().url().optional(),
      gallery: z.array(image()).optional(),
      publishDate: z.coerce.date().optional(),
    }),
});

export const collections = { projects };
