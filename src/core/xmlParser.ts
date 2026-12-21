/**
 * Hardened, zero-dependency deterministic XML parser & escaper.
 * Works identically in Node.js (MCP Server / Vitest) and browsers (Web UI).
 *
 * Security guarantees:
 * - Strictly rejects <!DOCTYPE, <!ENTITY, <!ELEMENT, <!ATTLIST, <!NOTATION (Zero XXE / Billion Laughs).
 * - Strictly rejects custom/unknown entity references (&custom;).
 * - Enforces maximum payload size (5 MB) and nesting depth (64).
 */

export interface XmlElement {
  rawTag: string;
  prefix: string | null;
  localName: string;
  attributes: Record<string, string>;
  children: XmlElement[];
  text: string;
}

export class XmlSecurityError extends Error {
  readonly ruleId: string;
  readonly detail: string;

  constructor(ruleId: string, message: string, detail: string) {
    super(message);
    this.name = 'XmlSecurityError';
    this.ruleId = ruleId;
    this.detail = detail;
  }
}

export class XmlParseError extends Error {
  readonly position: number;

  constructor(message: string, position: number) {
    super(message);
    this.name = 'XmlParseError';
    this.position = position;
  }
}

const MAX_XML_BYTES = 5 * 1024 * 1024;
const MAX_NESTING_DEPTH = 64;

const STANDARD_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/**
 * Decodes standard XML 1.0 predefined entities and numeric character references.
 * Rejects any custom/external entity reference as a security violation.
 */
function decodeXmlText(raw: string, basePos: number): string {
  if (!raw.includes('&')) return raw;

  return raw.replace(/&([^;\s&<]+);/g, (_match, entityName: string, offset: number) => {
    const predefined = STANDARD_ENTITIES[entityName];
    if (predefined !== undefined) return predefined;

    if (entityName.startsWith('#x') || entityName.startsWith('#X')) {
      const hex = entityName.slice(2);
      if (!/^[0-9a-fA-F]{1,6}$/.test(hex)) {
        throw new XmlParseError(`Invalid hexadecimal character reference "&${entityName};"`, basePos + offset);
      }
      const cp = Number.parseInt(hex, 16);
      if (!isValidXmlCodePoint(cp)) {
        throw new XmlParseError(`Disallowed XML Unicode code point U+${hex.toUpperCase()}`, basePos + offset);
      }
      return String.fromCodePoint(cp);
    }

    if (entityName.startsWith('#')) {
      const dec = entityName.slice(1);
      if (!/^[0-9]{1,7}$/.test(dec)) {
        throw new XmlParseError(`Invalid decimal character reference "&${entityName};"`, basePos + offset);
      }
      const cp = Number.parseInt(dec, 10);
      if (!isValidXmlCodePoint(cp)) {
        throw new XmlParseError(`Disallowed XML Unicode code point #${dec}`, basePos + offset);
      }
      return String.fromCodePoint(cp);
    }

    throw new XmlSecurityError(
      'SEC-XXE-01',
      `Custom XML entity reference "&${entityName};" is strictly forbidden.`,
      `Detected undeclared/custom entity "&${entityName};" at offset ${basePos + offset}.`
    );
  });
}

function isValidXmlCodePoint(cp: number): boolean {
  return (
    cp === 0x09 ||
    cp === 0x0a ||
    cp === 0x0d ||
    (cp >= 0x20 && cp <= 0xd7ff) ||
    (cp >= 0xe000 && cp <= 0xfffd) ||
    (cp >= 0x10000 && cp <= 0x10ffff)
  );
}

/**
 * Pre-scans raw XML to reject DOCTYPE / ENTITY / DTD declarations before tokenization.
 */
function assertNoXxeDeclarations(xml: string): void {
  if (/<!\s*DOCTYPE\b/i.test(xml)) {
    throw new XmlSecurityError(
      'SEC-XXE-01',
      'XML DOCTYPE declarations are strictly forbidden to prevent XXE and DTD attacks.',
      'Found forbidden "<!DOCTYPE" construct in XML payload.'
    );
  }
  if (/<!\s*ENTITY\b/i.test(xml)) {
    throw new XmlSecurityError(
      'SEC-XXE-01',
      'XML ENTITY declarations are strictly forbidden to prevent XXE and Billion Laughs attacks.',
      'Found forbidden "<!ENTITY" construct in XML payload.'
    );
  }
  if (/<!\s*(ELEMENT|ATTLIST|NOTATION)\b/i.test(xml)) {
    throw new XmlSecurityError(
      'SEC-XXE-01',
      'Inline DTD declarations (<!ELEMENT / <!ATTLIST / <!NOTATION) are strictly forbidden.',
      'Found forbidden inline DTD declaration in XML payload.'
    );
  }
}

function splitTagName(rawTag: string): { prefix: string | null; localName: string } {
  const idx = rawTag.indexOf(':');
  if (idx === -1) return { prefix: null, localName: rawTag };
  return {
    prefix: rawTag.slice(0, idx),
    localName: rawTag.slice(idx + 1),
  };
}

/**
 * Parses an XML string into a lightweight XmlElement root node.
 */
export function parseXml(rawXml: string): XmlElement {
  if (typeof rawXml !== 'string') {
    throw new XmlParseError('XML input must be a string.', 0);
  }
  if (rawXml.length > MAX_XML_BYTES) {
    throw new XmlSecurityError(
      'SEC-XXE-01',
      `XML payload exceeds maximum allowed size (${MAX_XML_BYTES} bytes).`,
      `Received ${rawXml.length} characters.`
    );
  }

  // Strip UTF-8 BOM if present
  const xml = rawXml.charCodeAt(0) === 0xfeff ? rawXml.slice(1) : rawXml;
  if (!xml.trim()) {
    throw new XmlParseError('XML input is empty.', 0);
  }

  // Security gate: reject any DOCTYPE / ENTITY / DTD constructs unconditionally
  assertNoXxeDeclarations(xml);

  const len = xml.length;
  let pos = 0;
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;

  const isWs = (ch: string): boolean => ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n';

  while (pos < len) {
    if (xml[pos] === '<') {
      // Comment: <!-- ... -->
      if (xml.startsWith('<!--', pos)) {
        const end = xml.indexOf('-->', pos + 4);
        if (end === -1) {
          throw new XmlParseError('Unterminated XML comment.', pos);
        }
        pos = end + 3;
        continue;
      }

      // Processing instruction: <? ... ?>
      if (xml.startsWith('<?', pos)) {
        const end = xml.indexOf('?>', pos + 2);
        if (end === -1) {
          throw new XmlParseError('Unterminated XML processing instruction.', pos);
        }
        pos = end + 2;
        continue;
      }

      // CDATA: <![CDATA[ ... ]]>
      if (xml.startsWith('<![CDATA[', pos)) {
        const end = xml.indexOf(']]>', pos + 9);
        if (end === -1) {
          throw new XmlParseError('Unterminated CDATA section.', pos);
        }
        if (stack.length > 0) {
          stack[stack.length - 1].text += xml.slice(pos + 9, end);
        }
        pos = end + 3;
        continue;
      }

      // End tag: </tag>
      if (xml.startsWith('</', pos)) {
        const startPos = pos;
        pos += 2;
        while (pos < len && isWs(xml[pos])) pos++;
        const nameStart = pos;
        while (pos < len && !isWs(xml[pos]) && xml[pos] !== '>') pos++;
        const closeTag = xml.slice(nameStart, pos);
        while (pos < len && isWs(xml[pos])) pos++;
        if (xml[pos] !== '>') {
          throw new XmlParseError(`Malformed closing tag "</${closeTag}".`, startPos);
        }
        pos++;

        if (stack.length === 0) {
          throw new XmlParseError(`Unexpected closing tag "</${closeTag}>" with no matching open element.`, startPos);
        }
        const current = stack.pop()!;
        if (current.rawTag !== closeTag) {
          throw new XmlParseError(
            `Mismatched closing tag: expected "</${current.rawTag}>" but found "</${closeTag}>".`,
            startPos
          );
        }
        continue;
      }

      // Any other <! construct (should already be caught, double-guard)
      if (xml.startsWith('<!', pos)) {
        throw new XmlSecurityError(
          'SEC-XXE-01',
          'Unsupported or forbidden XML markup declaration "<!..." detected.',
          `Disallowed declaration at offset ${pos}.`
        );
      }

      // Start tag: <tag attr="val"> or <tag />
      const tagStartPos = pos;
      pos++; // skip '<'
      const nameStart = pos;
      while (pos < len && !isWs(xml[pos]) && xml[pos] !== '>' && xml[pos] !== '/') {
        pos++;
      }
      const rawTag = xml.slice(nameStart, pos);
      if (!rawTag || !/^[A-Za-z_][\w.:-]*$/.test(rawTag)) {
        throw new XmlParseError(`Invalid XML tag name "${rawTag}".`, tagStartPos);
      }

      const attributes: Record<string, string> = {};
      let selfClosing = false;

      while (pos < len) {
        while (pos < len && isWs(xml[pos])) pos++;
        if (pos >= len) {
          throw new XmlParseError(`Unterminated start tag "<${rawTag}".`, tagStartPos);
        }
        if (xml[pos] === '>') {
          pos++;
          break;
        }
        if (xml[pos] === '/' && xml[pos + 1] === '>') {
          selfClosing = true;
          pos += 2;
          break;
        }

        // Parse attribute name
        const attrStart = pos;
        while (pos < len && !isWs(xml[pos]) && xml[pos] !== '=' && xml[pos] !== '>' && xml[pos] !== '/') {
          pos++;
        }
        const attrName = xml.slice(attrStart, pos);
        if (!attrName || !/^[A-Za-z_][\w.:-]*$/.test(attrName)) {
          throw new XmlParseError(`Invalid attribute name "${attrName}" on "<${rawTag}>".`, attrStart);
        }
        while (pos < len && isWs(xml[pos])) pos++;
        if (xml[pos] !== '=') {
          throw new XmlParseError(`Expected "=" after attribute "${attrName}" on "<${rawTag}>".`, pos);
        }
        pos++; // skip '='
        while (pos < len && isWs(xml[pos])) pos++;

        const quote = xml[pos];
        if (quote !== '"' && quote !== "'") {
          throw new XmlParseError(`Expected quoted value for attribute "${attrName}" on "<${rawTag}>".`, pos);
        }
        pos++;
        const valStart = pos;
        const valEnd = xml.indexOf(quote, valStart);
        if (valEnd === -1) {
          throw new XmlParseError(`Unterminated attribute value for "${attrName}" on "<${rawTag}>".`, valStart);
        }
        const rawAttrValue = xml.slice(valStart, valEnd);
        attributes[attrName] = decodeXmlText(rawAttrValue, valStart);
        pos = valEnd + 1;
      }

      const { prefix, localName } = splitTagName(rawTag);
      const node: XmlElement = {
        rawTag,
        prefix,
        localName,
        attributes,
        children: [],
        text: '',
      };

      if (stack.length === 0) {
        if (root !== null) {
          throw new XmlParseError(`Multiple root XML elements detected ("<${rawTag}>").`, tagStartPos);
        }
        root = node;
      } else {
        if (stack.length >= MAX_NESTING_DEPTH) {
          throw new XmlSecurityError(
            'SEC-XXE-01',
            `XML nesting depth exceeds maximum allowed limit (${MAX_NESTING_DEPTH}).`,
            `Excessive nesting at "<${rawTag}>".`
          );
        }
        stack[stack.length - 1].children.push(node);
      }

      if (!selfClosing) {
        stack.push(node);
      }
    } else {
      // Text content
      const textStart = pos;
      const nextLt = xml.indexOf('<', pos);
      const textEnd = nextLt === -1 ? len : nextLt;
      const rawSegment = xml.slice(textStart, textEnd);
      pos = textEnd;

      if (stack.length > 0) {
        stack[stack.length - 1].text += decodeXmlText(rawSegment, textStart);
      } else if (rawSegment.trim().length > 0) {
        throw new XmlParseError('Unexpected character data outside root XML element.', textStart);
      }
    }
  }

  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    throw new XmlParseError(`Unclosed XML element "<${unclosed.rawTag}>".`, len);
  }
  if (!root) {
    throw new XmlParseError('No root XML element found.', 0);
  }

  return root;
}

/** Find first direct child with matching localName */
export function findChild(el: XmlElement | null | undefined, localName: string): XmlElement | undefined {
  if (!el) return undefined;
  return el.children.find((child) => child.localName === localName);
}

/** Find all direct children with matching localName */
export function findChildren(el: XmlElement | null | undefined, localName: string): XmlElement[] {
  if (!el) return [];
  return el.children.filter((child) => child.localName === localName);
}

/** Traverse a sequence of localNames and return the first matching descendant element */
export function findByPath(el: XmlElement | null | undefined, path: string[]): XmlElement | undefined {
  let curr: XmlElement | undefined = el ?? undefined;
  for (const seg of path) {
    curr = findChild(curr, seg);
    if (!curr) return undefined;
  }
  return curr;
}

/** Traverse a sequence of localNames and return trimmed text content if non-empty */
export function getTextByPath(el: XmlElement | null | undefined, path: string[]): string | undefined {
  const node = findByPath(el, path);
  if (!node) return undefined;
  const trimmed = node.text.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Escapes all XML 1.0 special characters and strips disallowed control characters.
 * Prevents XML injection in generated e-invoices.
 */
export function escapeXml(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const code = str.charCodeAt(i);
    // Strip illegal XML 1.0 control characters (keep TAB 0x09, LF 0x0A, CR 0x0D)
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
      continue;
    }
    switch (ch) {
      case '&':
        out += '&amp;';
        break;
      case '<':
        out += '&lt;';
        break;
      case '>':
        out += '&gt;';
        break;
      case '"':
        out += '&quot;';
        break;
      case "'":
        out += '&apos;';
        break;
      default:
        out += ch;
    }
  }
  return out;
}
