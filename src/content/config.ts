import { defineCollection, z } from 'astro:content';

const projects = defineCollection({
  type: 'content',
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      titleLower: z.string(),
      blurb: z.string(),
      icon: image().optional(),
      description: z.string(),
      theme: z.string(),
      heroImage: image(),
      heroImageAlt: z.string(),
      backdropImage: image().optional(),
      status: z.enum(['in-development', 'crowdfunding', 'released']),
      order: z.number(),
      kickstarterUrl: z.string().url().optional(),
      itchUrl: z.string().url().optional(),
      gallery: z
        .array(
          z.object({
            image: image(),
            alt: z.string(),
          })
        )
        .optional(),
      publishDate: z.coerce.date().optional(),
    }),
});

export const collections = { projects };
