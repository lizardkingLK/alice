import { describe, expectTypeOf, it } from 'vitest';
import type { Prisma } from '@repo/types/prisma';

describe('GI-685 Prisma create compatibility', () => {
  it('keeps trigger-managed defaults optional in unchecked create inputs', () => {
    expectTypeOf<Prisma.work_itemsUncheckedCreateInput>().toMatchTypeOf<{
      work_item_number?: number;
    }>();
    expectTypeOf<Prisma.projectsUncheckedCreateInput>().toMatchTypeOf<{
      last_work_item_number?: number;
    }>();
  });

  it('keeps trigger-managed defaults optional in relation-aware create inputs', () => {
    expectTypeOf<Prisma.work_itemsCreateInput>().toMatchTypeOf<{
      work_item_number?: number;
    }>();
    expectTypeOf<Prisma.projectsCreateInput>().toMatchTypeOf<{
      last_work_item_number?: number;
    }>();
  });
});
