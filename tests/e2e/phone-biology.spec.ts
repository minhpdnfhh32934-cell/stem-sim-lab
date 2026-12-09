declare const process: { env: Record<string, string | undefined> };
import { test } from '@playwright/test';
import { phoneTopicTests } from './phone';

/**
 * Every biology lesson at a phone's size, by touch (plan #402 step 6). Its name matches
 * `HEAVY_3D`: specs that open biology topics run in the 3D project, with WebGL in software
 * (SwiftShader), never on the GPU.
 */
test.use({
  launchOptions: {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  },
});

phoneTopicTests('biology');
