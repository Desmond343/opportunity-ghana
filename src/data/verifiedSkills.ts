import type { Skill } from '../types/database.ts';
import { techSkills } from './skills/techSkills.ts';
import { businessSkills } from './skills/businessSkills.ts';
import { professionalSkills } from './skills/professionalSkills.ts';
import { creativeSkills } from './skills/creativeSkills.ts';
import { vocationalSkills } from './skills/vocationalSkills.ts';
import { agricultureSkills } from './skills/agricultureSkills.ts';
import { hospitalitySkills } from './skills/hospitalitySkills.ts';
import { beautySkills } from './skills/beautySkills.ts';
import { healthSkills } from './skills/healthSkills.ts';
import { educationSkills } from './skills/educationSkills.ts';

export const VERIFIED_REAL_SKILLS: Skill[] = [
  ...techSkills,
  ...businessSkills,
  ...professionalSkills,
  ...creativeSkills,
  ...vocationalSkills,
  ...agricultureSkills,
  ...hospitalitySkills,
  ...beautySkills,
  ...healthSkills,
  ...educationSkills
];
