import type { GlyphRenderItem, MotionHelpers, SampledPath } from './types'

export type CompiledMotionFn = (
  ctx: CanvasRenderingContext2D,
  glyphs: GlyphRenderItem[],
  paths: SampledPath[],
  t: number,
  params: Record<string, number>,
  helpers: MotionHelpers,
) => void

const FORBIDDEN_TOKENS = [
  'window',
  'document',
  'globalThis',
  'self',
  'top',
  'parent',
  'frames',
  'opener',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'Worker',
  'SharedWorker',
  'ServiceWorker',
  'importScripts',
  'eval',
  'Function',
  'AsyncFunction',
  'GeneratorFunction',
  'Reflect',
  'Proxy',
  'require',
  'process',
  'Buffer',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'navigator',
  'location',
  'history',
  'alert',
  'confirm',
  'prompt',
  'postMessage',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
  'WebAssembly',
  'SharedArrayBuffer',
  'Atomics',
  '__proto__',
  'constructor',
  'prototype',
]

export function validateMotionCode(code: string): string | null {
  if (!code || typeof code !== 'string') {
    return 'Animation code cannot be empty.'
  }
  if (code.length > 16000) {
    return 'Animation code exceeds the 16KB safety limit.'
  }
  if (/\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}|\\x[0-9a-fA-F]{2}/.test(code)) {
    return 'Unicode/hex escape sequences are blocked in sandboxed code.'
  }

  // Strip string literals & comments before scanning for forbidden identifiers
  const stripped = code
    .replace(/\/\/.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""')

  for (const token of FORBIDDEN_TOKENS) {
    const regex = new RegExp(`\\b${token}\\b`)
    if (regex.test(stripped)) {
      return `Blocked restricted identifier "${token}" in sandboxed code.`
    }
  }

  if (/\bimport\s*\(/.test(stripped) || /\bimport\s+/.test(stripped)) {
    return 'Dynamic or module imports are not allowed inside renderFrame.'
  }

  // Disallow brace-less loops so every loop is guaranteed to be instrumented with __guard()
  if (/\b(for|while)\s*\([^)]*\)\s*[^{]/.test(stripped) || /\bdo\s+[^{]/.test(stripped)) {
    return 'All for/while/do loops must use curly braces { ... } inside the sandbox.'
  }

  if (!/function\s+renderFrame\b/.test(code) && !/const\s+renderFrame\s*=/.test(code)) {
    return 'Code must define function renderFrame(ctx, glyphs, paths, t, params, helpers).'
  }

  return null
}

function instrumentLoops(code: string): string {
  let guarded = code.replace(
    /\b(for|while)\s*\(([^)]*)\)\s*\{/g,
    (_match, kw, cond) => `${kw} (${cond}) { __guard();`,
  )
  guarded = guarded.replace(/\bdo\s*\{/g, 'do { __guard();')
  return guarded
}

function wrapCanvasContext(ctx: CanvasRenderingContext2D): CanvasRenderingContext2D {
  return new Proxy(ctx, {
    get(target, prop) {
      if (prop === 'canvas') {
        return undefined
      }
      const val = Reflect.get(target, prop, target)
      return typeof val === 'function' ? val.bind(target) : val
    },
  })
}

export function compileRenderFrame(code: string): { fn: CompiledMotionFn | null; error: string | null } {
  const validationError = validateMotionCode(code)
  if (validationError) {
    return { fn: null, error: validationError }
  }

  try {
    const guardedBody = instrumentLoops(code)
    const factory = new Function(
      '__guard',
      'Math',
      'Array',
      'Object',
      'Number',
      'String',
      'Boolean',
      'Map',
      'Set',
      'window',
      'document',
      'globalThis',
      'self',
      'top',
      'parent',
      'frames',
      'fetch',
      'eval',
      'Function',
      'Reflect',
      'Proxy',
      'setTimeout',
      'setInterval',
      `"use strict";
      ${guardedBody}
      if (typeof renderFrame !== 'function') {
        throw new Error('renderFrame function was not defined.');
      }
      return renderFrame;`,
    )

    let ops = 0
    let startMs = 0
    const guard = () => {
      ops += 1
      if (ops > 25000) {
        throw new Error('Sandbox loop limit exceeded (25,000 iterations/frame).')
      }
      if ((ops & 255) === 0 && performance.now() - startMs > 16) {
        throw new Error('Sandbox execution time budget exceeded (>16ms/frame).')
      }
    }

    const compiled = factory(
      guard,
      Math,
      Array,
      Object,
      Number,
      String,
      Boolean,
      Map,
      Set,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ) as CompiledMotionFn

    const wrapped: CompiledMotionFn = (ctx, glyphs, paths, t, params, helpers) => {
      ops = 0
      startMs = performance.now()
      return compiled(wrapCanvasContext(ctx), glyphs, paths, t, params, helpers)
    }

    return { fn: wrapped, error: null }
  } catch (err) {
    return {
      fn: null,
      error: err instanceof Error ? err.message : 'Failed to compile animation function.',
    }
  }
}

export function executeRenderFrame(
  fn: CompiledMotionFn,
  ctx: CanvasRenderingContext2D,
  glyphs: GlyphRenderItem[],
  paths: SampledPath[],
  t: number,
  params: Record<string, number>,
  helpers: MotionHelpers,
): string | null {
  try {
    fn(ctx, glyphs, paths, t, params, helpers)
    return null
  } catch (err) {
    return err instanceof Error ? err.message : 'Runtime error in renderFrame.'
  }
}
