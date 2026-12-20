import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const experienceEntrySchema = z.object({
  title: z.string(),
  company: z.string(),
  dateOfInit: z.date(),
  description: z.string(),
  stack: z.array(z.string()),
});

const experienceCollection = defineCollection({
  loader: glob({
    base: "./src/content/experience",
    pattern: "**/*.{md,mdx}",
  }),
  schema: experienceEntrySchema,
});
export type ExperienceEntry = z.infer<typeof experienceEntrySchema>;

const projectEntrySchema = z.object({
  title: z.string(),
  description: z.string(),
  stack: z.array(z.string()),
});

const projectsCollection = defineCollection({
  loader: glob({
    base: "./src/content/projects",
    pattern: "**/*.{md,mdx}",
  }),
  schema: projectEntrySchema,
});
export type ProjectEntry = z.infer<typeof projectEntrySchema>;

export const collections = {
  experience: experienceCollection,
  projects: projectsCollection,
};
