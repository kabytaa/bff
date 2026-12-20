import {
  getDesignDefinition,
  type DesignDefinition,
  type DesignId,
} from './catalog';
import { guestRowSchema, type GuestRow } from './guests';
import { NOTO_FONT_DATA } from './font-data';

export const POINTS_PER_INCH = 72;
export const LETTER_PAGE = Object.freeze({
  width: 8.5 * POINTS_PER_INCH,
  height: 11 * POINTS_PER_INCH,
});
export const LANDSCAPE_LETTER_PAGE = Object.freeze({
  width: LETTER_PAGE.height,
  height: LETTER_PAGE.width,
});
export const UNFOLDED_CARD = Object.freeze({
  width: 3.5 * POINTS_PER_INCH,
  height: 4 * POINTS_PER_INCH,
});
export const FINISHED_CARD = Object.freeze({
  width: 3.5 * POINTS_PER_INCH,
  height: 2 * POINTS_PER_INCH,
});
export const CARDS_PER_SHEET = 4;
export type PrintLayoutId = 'landscape_6' | 'portrait_4';

export interface PrintLayoutDefinition {
  readonly id: PrintLayoutId;
  readonly name: string;
  readonly description: string;
  readonly page: { readonly width: number; readonly height: number };
  readonly columns: number;
  readonly rows: number;
  readonly cardsPerSheet: number;
  readonly minimumMargin: number;
}

export const PRINT_LAYOUTS = Object.freeze({
  portrait_4: Object.freeze({
    id: 'portrait_4',
    name: 'Portrait — 4 cards',
    description: 'Roomy margins for the widest printer compatibility.',
    page: LETTER_PAGE,
    columns: 2,
    rows: 2,
    cardsPerSheet: 4,
    minimumMargin: 54,
  }),
  landscape_6: Object.freeze({
    id: 'landscape_6',
    name: 'Landscape — 6 cards',
    description: 'Print-test layout with quarter-inch outer margins.',
    page: LANDSCAPE_LETTER_PAGE,
    columns: 3,
    rows: 2,
    cardsPerSheet: 6,
    minimumMargin: 18,
  }),
} as const satisfies Record<PrintLayoutId, PrintLayoutDefinition>);

export const PRINT_LAYOUT_IDS = Object.freeze(
  Object.keys(PRINT_LAYOUTS) as PrintLayoutId[],
);

export interface FontMetrics {
  readonly familyName: string;
  supportsText(text: string): boolean;
  widthOfTextAtSize(text: string, fontSize: number): number;
  heightAtSize(fontSize: number): number;
}

/** Canonical-equivalent rendering only; imported/stored names stay untouched. */
export function normalizeRenderText(text: string): string {
  return text.normalize('NFC');
}

/** Common Latin, including Vietnamese; unsupported shaping fails before export. */
export function isCommonLatinRenderText(text: string): boolean {
  const normalized = normalizeRenderText(text);
  return (
    /^[\u0020-\u024f\u1e00-\u1eff\u2000-\u206f]*$/u.test(normalized) &&
    !/\p{Mark}/u.test(normalized)
  );
}

function pinnedFontMetrics(
  familyName: string,
  data: {
    readonly unitsPerEm: number;
    readonly ascent: number;
    readonly advances: Readonly<Record<number, number>>;
  },
): FontMetrics {
  return Object.freeze({
    familyName,
    supportsText: (text: string) =>
      isCommonLatinRenderText(text) &&
      Array.from(normalizeRenderText(text)).every(
        (character) => data.advances[character.codePointAt(0)!] !== undefined,
      ),
    widthOfTextAtSize: (text: string, fontSize: number) =>
      (Array.from(normalizeRenderText(text)).reduce(
        (sum, character) =>
          sum + (data.advances[character.codePointAt(0)!] ?? Infinity),
        0,
      ) *
        fontSize) /
      data.unitsPerEm,
    heightAtSize: (fontSize: number) =>
      (data.ascent * fontSize) / data.unitsPerEm,
  });
}

/** Measured from the pinned font bytes; no large font parser in the browser. */
export const NOTO_SANS_METRICS = pinnedFontMetrics(
  'Noto Sans',
  NOTO_FONT_DATA.sans,
);
export const NOTO_SERIF_METRICS = pinnedFontMetrics(
  'Noto Serif',
  NOTO_FONT_DATA.serif,
);
/** Compatibility name; the metrics are no longer approximate. */
export const APPROXIMATE_NOTO_SANS_METRICS = NOTO_SANS_METRICS;

export interface FillRectangleCommand {
  readonly type: 'fill_rectangle';
  readonly role: 'face_background';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly color: string;
  readonly rotation: 0 | 180;
}

export interface StrokeRectangleCommand {
  readonly type: 'stroke_rectangle';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly color: string;
  readonly lineWidth: number;
}

export interface LineCommand {
  readonly type: 'line';
  readonly start: { readonly x: number; readonly y: number };
  readonly end: { readonly x: number; readonly y: number };
  readonly color: string;
  readonly lineWidth: number;
  readonly dash?: readonly number[];
}

export interface PathCommand {
  readonly type: 'path';
  readonly path: string;
  readonly fill?: string;
  readonly stroke?: string;
  readonly lineWidth?: number;
}

export interface TextCommand {
  readonly type: 'text';
  readonly text: string;
  readonly centerX: number;
  readonly centerY: number;
  readonly fontSize: number;
  readonly color: string;
  readonly rotation: 0 | 180;
  readonly role: 'instruction' | 'marker' | 'name' | 'table' | 'title';
  readonly fontFamily?: 'sans' | 'serif';
}

export type RenderCommand =
  | FillRectangleCommand
  | StrokeRectangleCommand
  | LineCommand
  | PathCommand
  | TextCommand;

export interface RenderPage {
  readonly kind: 'scale_check' | 'cards';
  readonly width: number;
  readonly height: number;
  readonly commands: readonly RenderCommand[];
}

export interface RenderManifest {
  readonly version: 1;
  readonly designId: DesignId;
  readonly layoutId: PrintLayoutId;
  readonly fontFamily: string;
  readonly guestCount: number;
  readonly pages: readonly RenderPage[];
}

export type RenderPreflightIssueCode =
  'invalid_guest' | 'text_does_not_fit' | 'unsupported_font_character';

export interface RenderPreflightIssue {
  readonly code: RenderPreflightIssueCode;
  readonly guestIndex: number;
  readonly field: 'marker' | 'name' | 'table' | 'title';
  readonly message: string;
}

export class RenderPreflightError extends Error {
  public readonly issues: readonly RenderPreflightIssue[];

  public constructor(issues: readonly RenderPreflightIssue[]) {
    super(issues.map((issue) => issue.message).join(' '));
    this.name = 'RenderPreflightError';
    this.issues = issues;
  }
}

export interface CreateRenderManifestInput {
  /** Only the separate calibration download includes this extra page. */
  readonly includeScaleCheck?: boolean;
  readonly guests: readonly GuestRow[];
  readonly designId: DesignId;
  readonly title?: string;
  readonly layoutId?: PrintLayoutId;
  readonly nameStyle?: NameStyle;
}

export interface NameStyle {
  readonly color: string;
  readonly position: 'top' | 'center' | 'bottom';
  readonly font: 'sans' | 'serif';
  readonly size: 'small' | 'medium' | 'large';
}

interface FittedName {
  readonly nameSize: number;
  readonly nameLines: readonly string[];
  readonly nameLineHeight: number;
  readonly nameOffset: number;
}

interface FittedGuestText extends FittedName {
  readonly detailOffset: number;
  readonly tableSize?: number;
  readonly markerSize?: number;
}

// Clear rectangles measured on the six pinned 7:4 illustrations, in points
// from the edges of an upright face. Recheck these when artwork changes.
// Custom artwork uses the neutral minimal-ivory geometry in both renderers.
const TEXT_INSETS = {
  'minimal-ivory': { side: 24, top: 16, bottom: 16 },
  'garden-sage': { side: 36, top: 42, bottom: 40 },
  'coastal-blue': { side: 39, top: 16, bottom: 30 },
  'rosewater-frame': { side: 44, top: 26, bottom: 26 },
  'midnight-gold': { side: 41, top: 20, bottom: 20 },
  'modern-charcoal': { side: 27, top: 32, bottom: 32 },
} as const satisfies Record<
  DesignId,
  { side: number; top: number; bottom: number }
>;
type TextInsets = (typeof TEXT_INSETS)[DesignId];
const NAME_DETAIL_GAP = 6;
// Conservative reserve below the PDF's ascender-centered text baseline.
// Both pinned Noto fonts have a descent below 0.35 em; SVG shares these bounds.
const DESCENDER_RESERVE_EM = 0.35;

function fitText(
  text: string,
  metrics: FontMetrics,
  maximumWidth: number,
  maximumSize: number,
  minimumSize: number,
): number | undefined {
  for (let size = maximumSize; size >= minimumSize; size -= 0.25) {
    if (
      metrics.widthOfTextAtSize(text, size) <= maximumWidth &&
      metrics.heightAtSize(size) <= FINISHED_CARD.height * 0.34
    ) {
      return size;
    }
  }
  return undefined;
}

function balancedNameSplit(
  text: string,
  metrics: FontMetrics,
  boundaries: Iterable<RegExpMatchArray>,
  keepBoundary: boolean,
): readonly string[] | undefined {
  let best: readonly string[] | undefined;
  let bestWidth = Infinity;
  let bestDifference = Infinity;
  for (const boundary of boundaries) {
    const start = boundary.index!;
    const end = start + boundary[0].length;
    const lines = [text.slice(0, keepBoundary ? end : start), text.slice(end)];
    if (lines.some((line) => line.length === 0)) continue;
    const widths = lines.map((line) => metrics.widthOfTextAtSize(line, 1));
    const widest = Math.max(...widths);
    const difference = Math.abs(widths[0]! - widths[1]!);
    if (
      widest < bestWidth ||
      (widest === bestWidth && difference < bestDifference)
    ) {
      best = Object.freeze(lines);
      bestWidth = widest;
      bestDifference = difference;
    }
  }
  return best;
}

function fitName(
  text: string,
  metrics: FontMetrics,
  detailMetrics: FontMetrics,
  tableSize: number | undefined,
  markerSize: number | undefined,
  insets: TextInsets,
  detailOffset: number,
  style?: NameStyle,
): FittedName | undefined {
  const maximumSize =
    style?.size === 'small' ? 18 : style?.size === 'medium' ? 22 : 26;
  const hasDetails = tableSize !== undefined || markerSize !== undefined;
  const preferredCenter =
    FINISHED_CARD.height / 2 +
    (style?.position === 'top'
      ? 38
      : style?.position === 'bottom'
        ? -28
        : hasDetails
          ? 10
          : 0);
  const maximumWidth = FINISHED_CARD.width - 2 * insets.side;
  let minimumY: number = insets.bottom;
  let maximumY = FINISHED_CARD.height - insets.top;
  for (const [size, offset] of [
    [tableSize, detailOffset],
    [markerSize, tableSize === undefined ? detailOffset : detailOffset + 14],
  ] as const) {
    if (size === undefined) continue;
    const halfHeight = detailMetrics.heightAtSize(size) / 2;
    if (style?.position === 'bottom') {
      maximumY = Math.min(
        maximumY,
        FINISHED_CARD.height / 2 +
          offset -
          halfHeight -
          size * DESCENDER_RESERVE_EM -
          NAME_DETAIL_GAP,
      );
    } else {
      minimumY = Math.max(
        minimumY,
        FINISHED_CARD.height / 2 - offset + halfHeight + NAME_DETAIL_GAP,
      );
    }
  }

  const fitLines = (
    lines: readonly string[],
    minimumSize: number,
  ): FittedName | undefined => {
    // Font advances scale linearly. Shape each candidate once, not at every
    // quarter-point size (important for embedded-font 500-card exports).
    const widths = lines.map((line) => metrics.widthOfTextAtSize(line, 1));
    for (let size = maximumSize; size >= minimumSize; size -= 0.25) {
      const width = Math.max(...widths) * size;
      // The middle strip between the two sprigs is wider. Keep long
      // lines large when the entire block fits inside that strip.
      const middleStrip = width > maximumWidth;
      if (middleStrip && (insets !== TEXT_INSETS['garden-sage'] || width > 196))
        continue;
      const lineHeight = size * 1.25;
      const upperExtent =
        metrics.heightAtSize(size) / 2 + ((lines.length - 1) * lineHeight) / 2;
      const lowerExtent = upperExtent + size * DESCENDER_RESERVE_EM;
      const lowestCenter =
        (middleStrip ? Math.max(minimumY, 47) : minimumY) + lowerExtent;
      const highestCenter =
        (middleStrip ? Math.min(maximumY, 94) : maximumY) - upperExtent;
      if (lowestCenter > highestCenter) continue;
      const center = Math.max(
        lowestCenter,
        Math.min(preferredCenter, highestCenter),
      );
      return Object.freeze({
        nameSize: size,
        nameLines: Object.freeze([...lines]),
        nameLineHeight: lineHeight,
        // Embedded and pinned metrics may differ by a floating-point ulp.
        nameOffset: Number((center - FINISHED_CARD.height / 2).toFixed(10)),
      });
    }
    return undefined;
  };

  const normalized = normalizeRenderText(text);
  const single = [normalized];
  // A modest reduction keeps medium names natural; never shrink a long name
  // into tiny text before trying two balanced lines.
  const preferredSingle = fitLines(single, maximumSize * 0.85);
  if (preferredSingle) return preferredSingle;
  // Ordinary word spaces only: NBSP, narrow NBSP and figure spaces stay intact.
  const words = balancedNameSplit(
    normalized,
    metrics,
    normalized.matchAll(/[ \u2000-\u2006\u2008-\u200a\u205f]+/gu),
    false,
  );
  const wrapped = words ? fitLines(words, 8) : undefined;
  if (wrapped) return wrapped;
  // A fallback at an existing ordinary hyphen keeps that hyphen visible.
  const hyphenated = balancedNameSplit(
    normalized,
    metrics,
    normalized.matchAll(/-/gu),
    true,
  );
  return (
    (hyphenated ? fitLines(hyphenated, 8) : undefined) ?? fitLines(single, 8)
  );
}

function fitGuest(
  guest: GuestRow,
  guestIndex: number,
  designId: DesignId,
  metrics: FontMetrics,
  nameMetrics: FontMetrics = metrics,
  nameStyle?: NameStyle,
):
  | { readonly ok: true; readonly fitted: FittedGuestText }
  | { readonly ok: false; readonly issues: readonly RenderPreflightIssue[] } {
  const issues: RenderPreflightIssue[] = [];
  const fields = [
    ['name', guest.name],
    ['table', guest.table],
    ['marker', guest.marker],
  ] as const;
  for (const [field, value] of fields) {
    const fieldMetrics = field === 'name' ? nameMetrics : metrics;
    if (value !== undefined && !fieldMetrics.supportsText(value)) {
      issues.push({
        code: 'unsupported_font_character',
        guestIndex,
        field,
        message: `Guest ${guestIndex + 1} ${field} contains a character unavailable in ${fieldMetrics.familyName}.`,
      });
    }
  }

  const nameSupported = nameMetrics.supportsText(guest.name);
  const tableSupported =
    guest.table === undefined || metrics.supportsText(guest.table);
  const markerSupported =
    guest.marker === undefined || metrics.supportsText(guest.marker);
  const insets = TEXT_INSETS[designId];
  const detailWidth = Math.min(200, FINISHED_CARD.width - 2 * insets.side);
  const tableSize =
    guest.table === undefined || !tableSupported
      ? undefined
      : fitText(guest.table, metrics, detailWidth, 11, 7);
  const markerSize =
    guest.marker === undefined || !markerSupported
      ? undefined
      : fitText(guest.marker, metrics, detailWidth, 9, 6);
  // Keep the outside label off the decoration. A second label sits
  // 14 pt beyond the first. Reserve its ascent or descent as appropriate.
  const outerSize = markerSize ?? tableSize ?? 0;
  const above = nameStyle?.position === 'bottom';
  const outerExtent =
    metrics.heightAtSize(outerSize) / 2 +
    (above ? 0 : outerSize * DESCENDER_RESERVE_EM);
  let outerInset: number = above ? insets.top : insets.bottom;
  // Short table numbers can sit between the bottom leaves. Keep the
  // extra room for two-line names and for cards with a meal marker.
  const label = guest.marker ?? guest.table;
  if (designId === 'garden-sage' && !above && label && outerSize) {
    const labelWidth = metrics.widthOfTextAtSize(label, outerSize);
    if (labelWidth <= 34) outerInset = 29;
    else if (labelWidth <= 150) outerInset = 37;
  }
  const detailOffset = Math.min(
    designId === 'garden-sage' ? 25 : 20,
    FINISHED_CARD.height / 2 -
      outerInset -
      outerExtent -
      (markerSize && tableSize ? 14 : 0),
  );
  const name = nameSupported
    ? fitName(
        guest.name,
        nameMetrics,
        metrics,
        tableSize,
        markerSize,
        insets,
        detailOffset,
        nameStyle,
      )
    : undefined;

  for (const [field, value, size] of [
    ['name', guest.name, name?.nameSize],
    ['table', guest.table, tableSize],
    ['marker', guest.marker, markerSize],
  ] as const) {
    const isSupported =
      field === 'name'
        ? nameSupported
        : field === 'table'
          ? tableSupported
          : markerSupported;
    if (value !== undefined && isSupported && size === undefined) {
      issues.push({
        code: 'text_does_not_fit',
        guestIndex,
        field,
        message: `Guest ${guestIndex + 1} ${field} cannot fit without clipping.`,
      });
    }
  }

  if (issues.length > 0 || name === undefined) {
    return { ok: false, issues: Object.freeze(issues) };
  }
  return {
    ok: true,
    fitted: Object.freeze({
      ...name,
      detailOffset,
      ...(tableSize === undefined ? {} : { tableSize }),
      ...(markerSize === undefined ? {} : { markerSize }),
    }),
  };
}

export function preflightRender(
  input: CreateRenderManifestInput,
  metrics: FontMetrics = APPROXIMATE_NOTO_SANS_METRICS,
  nameMetrics: FontMetrics = metrics === NOTO_SANS_METRICS
    ? NOTO_SERIF_METRICS
    : metrics,
): readonly RenderPreflightIssue[] {
  const issues: RenderPreflightIssue[] = [];
  if (input.title !== undefined) {
    const title = input.title.trim() || 'TableCards print check';
    const supported = metrics.supportsText(title);
    if (
      !supported ||
      fitText(
        title,
        metrics,
        PRINT_LAYOUTS[input.layoutId ?? 'portrait_4'].page.width - 112,
        24,
        10,
      ) === undefined
    ) {
      issues.push({
        code: supported ? 'text_does_not_fit' : 'unsupported_font_character',
        guestIndex: -1,
        field: 'title',
        message: supported
          ? 'The event name is too long for the print-check title. Shorten it.'
          : 'The event name contains a character the print font cannot render.',
      });
    }
  }
  const selectedNameMetrics =
    input.nameStyle?.font === 'serif' ? nameMetrics : metrics;
  for (let index = 0; index < input.guests.length; index += 1) {
    const guest = input.guests[index];
    const parsed = guestRowSchema.safeParse(guest);
    if (!parsed.success) {
      issues.push({
        code: 'invalid_guest',
        guestIndex: index,
        field: 'name',
        message: `Guest ${index + 1} is invalid: ${parsed.error.issues[0]?.message ?? 'invalid guest'}.`,
      });
      continue;
    }
    const fitted = fitGuest(
      parsed.data,
      index,
      input.designId,
      metrics,
      selectedNameMetrics,
      input.nameStyle,
    );
    if (!fitted.ok) {
      issues.push(...fitted.issues);
    }
  }
  return Object.freeze(issues);
}

function addFace(
  commands: RenderCommand[],
  guest: GuestRow,
  fitted: FittedGuestText,
  design: DesignDefinition,
  x: number,
  y: number,
  rotation: 0 | 180,
  nameStyle?: NameStyle,
): void {
  commands.push(
    Object.freeze({
      type: 'fill_rectangle',
      role: 'face_background',
      x,
      y,
      width: FINISHED_CARD.width,
      height: FINISHED_CARD.height,
      color: design.palette.background,
      rotation,
    }),
  );
  const direction = rotation === 0 ? 1 : -1;
  const centerY = y + FINISHED_CARD.height / 2;
  const detailsDirection =
    nameStyle?.position === 'bottom' ? -direction : direction;
  fitted.nameLines.forEach((line, index) => {
    const lineOffset =
      ((fitted.nameLines.length - 1) / 2 - index) * fitted.nameLineHeight;
    commands.push(
      Object.freeze({
        type: 'text',
        text: line,
        centerX: x + FINISHED_CARD.width / 2,
        centerY: centerY + direction * (fitted.nameOffset + lineOffset),
        fontSize: fitted.nameSize,
        color: nameStyle?.color ?? design.palette.text,
        rotation,
        role: 'name',
        fontFamily: nameStyle?.font ?? 'sans',
      }),
    );
  });
  if (guest.table !== undefined && fitted.tableSize !== undefined) {
    commands.push(
      Object.freeze({
        type: 'text',
        text: normalizeRenderText(guest.table),
        centerX: x + FINISHED_CARD.width / 2,
        centerY: centerY - detailsDirection * fitted.detailOffset,
        fontSize: fitted.tableSize,
        color: design.palette.secondaryText,
        rotation,
        role: 'table',
      }),
    );
  }
  if (guest.marker !== undefined && fitted.markerSize !== undefined) {
    commands.push(
      Object.freeze({
        type: 'text',
        text: normalizeRenderText(guest.marker),
        centerX: x + FINISHED_CARD.width / 2,
        centerY:
          centerY -
          detailsDirection *
            (fitted.detailOffset + (guest.table === undefined ? 0 : 14)),
        fontSize: fitted.markerSize,
        color: design.palette.accent,
        rotation,
        role: 'marker',
      }),
    );
  }
}

function createScaleCheckPage(
  metrics: FontMetrics,
  title: string,
  layout: PrintLayoutDefinition,
): RenderPage {
  const page = layout.page;
  const upperBand = page.height * 0.82;
  const squareY = page.height * 0.58;
  const cardY = page.height * 0.27;
  const titleSize = metrics.supportsText(title)
    ? fitText(title, metrics, page.width - 112, 24, 10)
    : undefined;
  if (titleSize === undefined) {
    throw new Error(
      'The print-check title cannot be rendered without clipping.',
    );
  }
  const commands: RenderCommand[] = [
    Object.freeze({
      type: 'text',
      text: normalizeRenderText(title),
      centerX: page.width / 2,
      centerY: upperBand + 24,
      fontSize: titleSize,
      color: '#111111',
      rotation: 0,
      role: 'title',
    }),
    Object.freeze({
      type: 'text',
      text: 'Print at 100% / Actual Size. Do not use Fit or Shrink.',
      centerX: page.width / 2,
      centerY: upperBand - 14,
      fontSize: 12,
      color: '#333333',
      rotation: 0,
      role: 'instruction',
    }),
    Object.freeze({
      type: 'stroke_rectangle',
      x: (page.width - POINTS_PER_INCH) / 2,
      y: squareY,
      width: POINTS_PER_INCH,
      height: POINTS_PER_INCH,
      color: '#111111',
      lineWidth: 1,
    }),
    Object.freeze({
      type: 'text',
      text: 'This square must measure exactly 1 inch on every side.',
      centerX: page.width / 2,
      centerY: squareY - 26,
      fontSize: 10,
      color: '#333333',
      rotation: 0,
      role: 'instruction',
    }),
    Object.freeze({
      type: 'stroke_rectangle',
      x: (page.width - FINISHED_CARD.width) / 2,
      y: cardY,
      width: FINISHED_CARD.width,
      height: FINISHED_CARD.height,
      color: '#111111',
      lineWidth: 1,
    }),
    Object.freeze({
      type: 'text',
      text: 'Finished card: 3.5 x 2 inches',
      centerX: page.width / 2,
      centerY: cardY - 24,
      fontSize: 10,
      color: '#333333',
      rotation: 0,
      role: 'instruction',
    }),
  ];

  for (const command of commands) {
    if (command.type === 'text' && !metrics.supportsText(command.text)) {
      throw new Error(
        `The selected font cannot render scale-page text: ${command.text}`,
      );
    }
  }
  return Object.freeze({
    kind: 'scale_check',
    width: page.width,
    height: page.height,
    commands: Object.freeze(commands),
  });
}

function createCardsPage(
  guests: readonly GuestRow[],
  guestOffset: number,
  design: DesignDefinition,
  metrics: FontMetrics,
  nameMetrics: FontMetrics,
  layout: PrintLayoutDefinition,
  nameStyle?: NameStyle,
): RenderPage {
  const commands: RenderCommand[] = [];
  const origin = {
    x: (layout.page.width - UNFOLDED_CARD.width * layout.columns) / 2,
    y: (layout.page.height - UNFOLDED_CARD.height * layout.rows) / 2,
  };
  for (let slot = 0; slot < guests.length; slot += 1) {
    const guest = guests[slot];
    if (!guest) {
      continue;
    }
    const column = slot % layout.columns;
    const rowFromTop = Math.floor(slot / layout.columns);
    const x = origin.x + column * UNFOLDED_CARD.width;
    const y = origin.y + (layout.rows - 1 - rowFromTop) * UNFOLDED_CARD.height;
    const fitted = fitGuest(
      guest,
      guestOffset + slot,
      design.id,
      metrics,
      nameMetrics,
      nameStyle,
    );
    if (!fitted.ok) {
      throw new RenderPreflightError(fitted.issues);
    }

    addFace(commands, guest, fitted.fitted, design, x, y, 0, nameStyle);
    addFace(
      commands,
      guest,
      fitted.fitted,
      design,
      x,
      y + FINISHED_CARD.height,
      180,
      nameStyle,
    );
    commands.push(
      Object.freeze({
        type: 'stroke_rectangle',
        x,
        y,
        width: UNFOLDED_CARD.width,
        height: UNFOLDED_CARD.height,
        color: '#686868',
        lineWidth: 0.5,
      }),
      Object.freeze({
        type: 'line',
        start: Object.freeze({ x, y: y + FINISHED_CARD.height }),
        end: Object.freeze({
          x: x + UNFOLDED_CARD.width,
          y: y + FINISHED_CARD.height,
        }),
        color: '#777777',
        lineWidth: 0.5,
        dash: Object.freeze([4, 3]),
      }),
    );
  }

  return Object.freeze({
    kind: 'cards',
    width: layout.page.width,
    height: layout.page.height,
    commands: Object.freeze(commands),
  });
}

export function createRenderManifest(
  input: CreateRenderManifestInput,
  metrics: FontMetrics = APPROXIMATE_NOTO_SANS_METRICS,
  nameMetrics: FontMetrics = metrics === NOTO_SANS_METRICS
    ? NOTO_SERIF_METRICS
    : metrics,
): RenderManifest {
  const issues = preflightRender(input, metrics, nameMetrics);
  if (issues.length > 0) {
    throw new RenderPreflightError(issues);
  }
  const design = getDesignDefinition(input.designId);
  const layout = PRINT_LAYOUTS[input.layoutId ?? 'portrait_4'];
  const selectedNameMetrics =
    input.nameStyle?.font === 'serif' ? nameMetrics : metrics;
  const pages: RenderPage[] = [];
  if (input.includeScaleCheck) {
    pages.push(
      createScaleCheckPage(
        metrics,
        input.title?.trim() || 'TableCards print check',
        layout,
      ),
    );
  }
  for (
    let offset = 0;
    offset < input.guests.length;
    offset += layout.cardsPerSheet
  ) {
    pages.push(
      createCardsPage(
        input.guests.slice(offset, offset + layout.cardsPerSheet),
        offset,
        design,
        metrics,
        selectedNameMetrics,
        layout,
        input.nameStyle,
      ),
    );
  }
  return Object.freeze({
    version: 1,
    designId: input.designId,
    layoutId: layout.id,
    fontFamily: metrics.familyName,
    guestCount: input.guests.length,
    pages: Object.freeze(pages),
  });
}

export interface SvgRenderOptions {
  readonly backgroundImageHref?: string;
}

export function renderDesignFaceToSvg(
  designId: DesignId,
  options: SvgRenderOptions = {},
): string {
  const design = getDesignDefinition(designId);
  const guest = { name: 'Alex Morgan', table: 'TABLE 8' };
  const fitted = fitGuest(guest, 0, designId, APPROXIMATE_NOTO_SANS_METRICS);
  if (!fitted.ok) throw new RenderPreflightError(fitted.issues);
  const commands: RenderCommand[] = [];
  addFace(commands, guest, fitted.fitted, design, 0, 0, 0);
  return renderManifestPageToSvg(
    Object.freeze({
      version: 1,
      designId,
      layoutId: 'portrait_4',
      fontFamily: APPROXIMATE_NOTO_SANS_METRICS.familyName,
      guestCount: 1,
      pages: Object.freeze([
        Object.freeze({
          kind: 'cards',
          width: FINISHED_CARD.width,
          height: FINISHED_CARD.height,
          commands: Object.freeze(commands),
        }),
      ]),
    }),
    0,
    options,
  );
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function renderManifestPageToSvg(
  manifest: RenderManifest,
  pageIndex: number,
  options: SvgRenderOptions = {},
): string {
  const page = manifest.pages[pageIndex];
  if (!page) {
    throw new RangeError(`Page ${pageIndex} does not exist.`);
  }
  const body = page.commands
    .map((command) => {
      if (command.type === 'fill_rectangle') {
        if (options.backgroundImageHref !== undefined) {
          const y = page.height - command.y - command.height;
          const centerX = command.x + command.width / 2;
          const centerY = y + command.height / 2;
          const transform =
            command.rotation === 0
              ? ''
              : ` transform="rotate(180 ${centerX} ${centerY})"`;
          return `<image href="${escapeXml(options.backgroundImageHref)}" x="${command.x}" y="${y}" width="${command.width}" height="${command.height}" preserveAspectRatio="none"${transform}/>`;
        }
        return `<rect x="${command.x}" y="${page.height - command.y - command.height}" width="${command.width}" height="${command.height}" fill="${command.color}"/>`;
      }
      if (command.type === 'stroke_rectangle') {
        return `<rect x="${command.x}" y="${page.height - command.y - command.height}" width="${command.width}" height="${command.height}" fill="none" stroke="${command.color}" stroke-width="${command.lineWidth}"/>`;
      }
      if (command.type === 'line') {
        const dash = command.dash
          ? ` stroke-dasharray="${command.dash.join(' ')}"`
          : '';
        return `<line x1="${command.start.x}" y1="${page.height - command.start.y}" x2="${command.end.x}" y2="${page.height - command.end.y}" stroke="${command.color}" stroke-width="${command.lineWidth}"${dash}/>`;
      }
      if (command.type === 'path') {
        const fill = command.fill ?? 'none';
        const stroke = command.stroke ?? 'none';
        const lineWidth = command.lineWidth ?? 0;
        return `<path d="${escapeXml(command.path)}" fill="${fill}" stroke="${stroke}" stroke-width="${lineWidth}" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 ${page.height}) scale(1 -1)"/>`;
      }
      const y = page.height - command.centerY;
      const transform =
        command.rotation === 0
          ? ''
          : ` transform="rotate(180 ${command.centerX} ${y})"`;
      const family =
        command.fontFamily === 'serif'
          ? 'Noto Serif, serif'
          : manifest.fontFamily;
      // CSS is required: browsers do not consistently honor the font-* SVG
      // presentation attributes. Geometric precision also avoids inheriting
      // UI legibility/hinting adjustments that change scaled preview advances.
      // Match the PDF alphabetic baseline. SVG "middle" uses x-height,
      // which lifted the preview into the leaves. Rotate about the face text
      // center, not the adjusted baseline.
      const font =
        command.fontFamily === 'serif' ? NOTO_SERIF_METRICS : NOTO_SANS_METRICS;
      const baseline = y + font.heightAtSize(command.fontSize) / 2;
      return `<text x="${command.centerX}" y="${baseline}" text-anchor="middle" xml:space="preserve" font-family="${escapeXml(family)}" style="font-kerning:none;font-variant-ligatures:none;text-rendering:geometricPrecision" font-size="${command.fontSize}" fill="${command.color}"${transform}>${escapeXml(command.text)}</text>`;
    })
    .join('');
  const sheetNumber = manifest.pages
    .slice(0, pageIndex + 1)
    .filter((entry) => entry.kind === 'cards').length;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${page.width} ${page.height}" role="img" aria-label="TableCards ${page.kind === 'scale_check' ? 'scale check' : `print sheet ${sheetNumber}`}">${body}</svg>`;
}
