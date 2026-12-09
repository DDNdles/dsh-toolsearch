import React from 'react';
import { IconSearchOutlineMedium } from '@deepseek-ai/dsh-client-ui-primitives';
import de from '../../locale/de.json' with { type: 'json' };
import en from '../../locale/en.json' with { type: 'json' };
import es from '../../locale/es.json' with { type: 'json' };
import fr from '../../locale/fr.json' with { type: 'json' };
import ja from '../../locale/ja.json' with { type: 'json' };
import pt from '../../locale/pt.json' with { type: 'json' };
import ru from '../../locale/ru.json' with { type: 'json' };
import zh from '../../locale/zh.json' with { type: 'json' };
import { flattenDictionary } from './locale.js';
import { ToolSearchSettingsSection } from './settings.js';
import { TOOLSEARCH_CSS } from './styles.js';

export { RemoteCallError, rpc } from './rpc.js';

const NS = 'dsh-toolsearch';
const SECTION_ID = 'dsh-toolsearch';
export const inject = ['connection', 'locale', 'slots'];

export function apply(ctx: any) {
  ctx.effect(() =>
    ctx.locale.register(NS, {
      de: flattenDictionary(de),
      en: flattenDictionary(en),
      es: flattenDictionary(es),
      fr: flattenDictionary(fr),
      ja: flattenDictionary(ja),
      pt: flattenDictionary(pt),
      ru: flattenDictionary(ru),
      zh: flattenDictionary(zh),
    }),
  );
  const t = ctx.locale.bind(NS);

  ctx.effect(() => {
    const style = document.createElement('style');
    style.dataset.plugin = SECTION_ID;
    style.textContent = TOOLSEARCH_CSS;
    document.head.append(style);
    return () => style.remove();
  });

  ctx.effect(() =>
    ctx.slots.inject('settings.section', () =>
      ctx.slots.register(
        {
          name: 'settings.section',
          id: SECTION_ID,
          order: 26,
          label: () => t('settings.nav'),
          locale: NS,
          inject: () => ({ ctx, t }),
        },
        ToolSearchSettingsSection,
      ),
    ),
  );

  ctx.effect(() =>
    ctx.slots.inject('settings.section.icon', () =>
      ctx.slots.register(
        {
          name: 'settings.section.icon',
          id: SECTION_ID,
          locale: NS,
        },
        ({ size }: any) => <IconSearchOutlineMedium size={size ?? 16} />,
      ),
    ),
  );
}
