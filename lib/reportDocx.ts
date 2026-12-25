// The finished report as an editable Word file. It is built from the same HTML that is shown and
// printed, so the Word file and the PDF can never say different things. Runs in the browser.
import { LETTERHEADS, PAGES, isFormatId } from './reportFormat'
import type { FileChild, IRunOptions, IParagraphOptions, ParagraphChild } from 'docx'

const TWIP = 56.6929            // per mm
const PX = 96 / 25.4            // per mm
const EMU = 36000               // per mm
const BLOCK = /^(P|DIV|TABLE|OL|UL|H[1-6]|HR|BLOCKQUOTE|SECTION)$/

type Style = Pick<IRunOptions, 'underline' | 'bold' | 'italics' | 'color' | 'size'>

export async function reportDocx(html: string): Promise<{ blob: Blob; name: string }> {
    const D = await import('docx')
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const id = doc.body.dataset.format, page = PAGES[isFormatId(id) ? id : 'axis']
    const LINE = Math.round(page.line / 1.172 * 240)      // Cambria's own line is 1.172 of its size
    const TEXT = Math.round((page.w - page.left - page.right) * TWIP)
    const hasClass = (e: Element, c: string) => e.classList.contains(c)
    const line = { style: D.BorderStyle.SINGLE, size: 4, color: '000000' }
    const borders = { top: line, bottom: line, left: line, right: line }
    let lists = 0

    // ── text ──
    const runs = (n: Node, st: Style): ParagraphChild[] => [...n.childNodes].flatMap((c): ParagraphChild[] => {
        if (c.nodeType === 3) {
            const text = (c.textContent || '').replace(/\s+/g, ' ')
            return text ? [new D.TextRun({ ...st, text })] : []
        }
        if (!(c instanceof Element) || /^(STYLE|SCRIPT|IMG)$/.test(c.tagName)) return []
        if (c.tagName === 'BR') return [new D.TextRun({ break: 1 })]
        const inner = runs(c, styleOf(c, st))
        // the number of a document, or of a question: followed by a tab, so the text hangs clear of it
        if (hasClass(c, 'r')) return [new D.TextRun({ children: [new D.Tab()] }), ...inner]
        return hasClass(c, 'dn') || hasClass(c, 'bk') || (c.parentElement && hasClass(c.parentElement, 'qn') && !c.previousElementSibling) ? [...inner, new D.TextRun({ children: [new D.Tab()] })] : inner
    })
    const styleOf = (e: Element, st: Style): Style => ({
        ...st,
        ...(/^(STRONG|B|TH|H[1-6])$/.test(e.tagName) || hasClass(e, 'ph') || hasClass(e, 'sph') ? { bold: true } : {}),
        ...(e.tagName === 'U' || (hasClass(e, 'ph') && e.closest('.lsr')) ? { underline: {} } : {}),
        ...(/^(EM|I)$/.test(e.tagName) ? { italics: true } : {}),
        ...(hasClass(e, 'draft') || hasClass(e, 'failed') ? { color: 'B91C1C' } : {}),
        ...(e.tagName === 'H1' ? { size: Math.max(24, page.pt * 2) } : hasClass(e, 'area') ? { size: 19 } : {}),
    })

    // ── paragraphs, lists and tables ──
    const para = (e: Element, st: Style, more: IParagraphOptions = {}) => {
        const inTable = !!e.closest('td,th'), hang = hasClass(e, 'qn') || !!e.closest('.di')
        const align = e.tagName === 'H1' || hasClass(e, 'sub') ? D.AlignmentType.CENTER : e.closest('.date,.sign') ? D.AlignmentType.RIGHT
            : e.closest('.ph,.refs,.refline,.bd,.to,.area') ? D.AlignmentType.LEFT : D.AlignmentType.JUSTIFIED
        const after = e.tagName === 'H1' || hasClass(e, 'date') ? 220 : hasClass(e, 'refs') ? 440 : hasClass(e, 'to') ? 110 : e.closest('.close') ? 170 : inTable ? 0 : hasClass(e, 'remarks') ? 330 : 110
        return new D.Paragraph({
            alignment: align,
            spacing: { line: e.closest('.area') ? 280 : LINE, after, ...(hasClass(e, 'remarks') ? { before: 440 } : hasClass(e, 'note') ? { before: 220 } : {}) },
            keepLines: hasClass(e, 'remarks'),
            keepNext: !!e.closest('tr.h') || hasClass(e, 'remarks') || (!!e.closest('.close') && !!e.nextElementSibling),
            ...(hang ? { indent: { left: 400, hanging: 400 }, tabStops: [{ type: D.TabStopType.LEFT, position: 400 }] } : {}),
            ...(hasClass(e, 'refline') ? { tabStops: [{ type: D.TabStopType.RIGHT, position: TEXT }] } : hasClass(e, 'bd') ? { tabStops: [{ type: D.TabStopType.LEFT, position: 1530 }] } : {}),
            ...more,
            children: runs(e, st),
        })
    }
    const blocks = (e: Element, st0: Style): FileChild[] => {
        const st = styleOf(e, st0)
        if (/^(STYLE|SCRIPT|IMG|HR)$/.test(e.tagName)) return []
        if (hasClass(e, 'signspace')) return [new D.Paragraph({ keepNext: true, spacing: { before: 1100 }, children: [] })]
        if (e.tagName === 'TABLE') return [table(e as HTMLTableElement, st)]
        if (e.tagName === 'OL' || e.tagName === 'UL') {
            const numbering = { reference: e.tagName !== 'OL' ? 'bullets' : e.closest('.lsr') ? 'brackets' : 'numbers', level: 0, instance: ++lists }
            return [...e.children].flatMap(li => {
                const inner = [...li.children].filter(c => BLOCK.test(c.tagName))
                // an item made of paragraphs: the first carries the number, the others follow under it
                return inner.length ? inner.map((c, i) => para(c, st, i ? { indent: { left: 400 } } : { numbering })) : [para(li, st, { numbering })]
            })
        }
        if (/^(P|H[1-6])$/.test(e.tagName) || hasClass(e, 'qn') || ![...e.children].some(c => BLOCK.test(c.tagName))) return e.textContent?.trim() ? [para(e, st)] : []
        // a container: its blocks in order, and any loose text between them as paragraphs of its own
        const out: FileChild[] = []
        let loose = doc.createElement('p')
        const flush = () => { if (loose.textContent?.trim()) { e.insertBefore(loose, null); out.push(para(loose, st)); loose.remove() } loose = doc.createElement('p') }
        for (const c of [...e.childNodes]) {
            if (c instanceof Element && BLOCK.test(c.tagName)) { flush(); out.push(...blocks(c, st)) }
            else loose.append(c.cloneNode(true))
        }
        flush()
        return out
    }
    const table = (t: HTMLTableElement, st: Style) => {
        const nested = !!t.parentElement?.closest('.tsr'), total = TEXT - (nested ? 240 : 0)
        const n = Math.max(1, ...[...t.rows].map(r => [...r.cells].reduce((a, c) => a + c.colSpan, 0)))
        const cols = [...t.querySelectorAll<HTMLElement>(':scope > colgroup > col')].map(c => Math.round(total * parseFloat(c.style.width) / 100))
        const widths = cols.length ? cols : hasClass(t, 'tsr') ? [Math.round(total * 0.49), total - Math.round(total * 0.49)] : Array<number>(n).fill(Math.floor(total / n))
        return new D.Table({
            width: { size: total, type: D.WidthType.DXA }, columnWidths: widths, layout: D.TableLayoutType.FIXED,
            rows: [...t.rows].map(r => {
                let col = 0
                return new D.TableRow({
                    cantSplit: hasClass(r, 'h'),
                    children: [...r.cells].map(c => {
                        const width = widths.slice(col, col + c.colSpan).reduce((a, b) => a + b, 0)
                        col += c.colSpan
                        const inner = blocks(c, st)
                        // Word needs a paragraph at the end of every cell
                        if (!inner.length || inner[inner.length - 1] instanceof D.Table) inner.push(new D.Paragraph({}))
                        return new D.TableCell({ columnSpan: c.colSpan, width: { size: width, type: D.WidthType.DXA }, borders, margins: { top: 15, bottom: 15, left: 120, right: 120 }, children: inner as (InstanceType<typeof D.Paragraph> | InstanceType<typeof D.Table>)[] })
                    }),
                })
            }),
        })
    }

    // ── the letterhead: pictures behind the text of the page header, so they are on every page ──
    const src = doc.querySelector('.fixed-head')?.getAttribute('src')
    const letterhead = Object.values(LETTERHEADS).find(l => l.head === src)
    const picture = async (svg: string, x: number, y: number, w: number, h: number) => {
        const res = await fetch(svg.replace(/\.svg$/, '.png'))
        if (!res.ok) throw new Error('The letterhead could not be loaded.')
        return new D.ImageRun({
            type: 'png', data: await res.arrayBuffer(), transformation: { width: w * PX, height: h * PX },
            floating: {
                behindDocument: true, allowOverlap: true, wrap: { type: D.TextWrappingType.NONE },
                horizontalPosition: { relative: D.HorizontalPositionRelativeFrom.PAGE, offset: Math.round(x * EMU) },
                verticalPosition: { relative: D.VerticalPositionRelativeFrom.PAGE, offset: Math.round(y * EMU) },
            },
        })
    }
    const k = page.w / 210, MARK = { w: 166 * k, h: 166 * k * 132 / 485 }
    const pictures = letterhead ? await Promise.all([
        ...(letterhead.mark ? [picture(letterhead.mark, (page.w - MARK.w) / 2, (page.h - MARK.h) / 2, MARK.w, MARK.h)] : []),
        picture(letterhead.head, 0, 0, page.w, letterhead.headMm * k), picture(letterhead.foot, 0, page.h - letterhead.footMm * k, page.w, letterhead.footMm * k),
    ]) : []

    const root = doc.querySelector('.sheet > tbody > tr > td') || doc.body
    const level = (format: 'decimal' | 'bullet', text: string) => [{ level: 0, format, text, alignment: D.AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 400 } } } }]
    const file = new D.Document({
        title: doc.title,
        compatibility: { doNotExpandShiftReturn: true },   // a justified line that ends in a line break is not stretched
        styles: { default: { document: { run: { font: 'Cambria', size: page.pt * 2 } } } },
        numbering: { config: [{ reference: 'numbers', levels: level('decimal', '%1.') }, { reference: 'brackets', levels: level('decimal', '%1)') }, { reference: 'bullets', levels: level('bullet', '•') }] },
        sections: [{
            properties: { page: {
                size: { width: Math.round(page.w * TWIP), height: Math.round(page.h * TWIP) },
                margin: { top: Math.round((letterhead ? letterhead.headMm * k + 6 : 15) * TWIP), bottom: Math.round((letterhead ? letterhead.footMm * k + 4 : 15) * TWIP), left: Math.round(page.left * TWIP), right: Math.round(page.right * TWIP), header: 0, footer: 0 },
            } },
            ...(pictures.length ? { headers: { default: new D.Header({ children: [new D.Paragraph({ children: pictures })] }) } } : {}),
            children: blocks(root, {}),
        }],
    })
    return { blob: await D.Packer.toBlob(file), name: (doc.title.replace(/[\\/:*?"<>|\s]+/g, ' ').trim() || 'Report') + '.docx' }
}

export async function downloadWord(html: string): Promise<void> {
    const { blob, name } = await reportDocx(html)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = name
    document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
