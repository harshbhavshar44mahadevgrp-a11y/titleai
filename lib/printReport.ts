// Opens the finished report in its own window and prints it once the letterhead has loaded. A fixed
// delay is not enough: on a slow connection the report would print on blank paper.
export async function printReport(html: string): Promise<void> {
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(html); w.document.close()
    const pause = (ms: number) => new Promise(r => setTimeout(r, ms))
    // Watch the images themselves: a window filled by document.write says it has finished loading at once.
    const images = [...w.document.images], giveUp = Date.now() + 20000
    do await pause(200)
    while (!w.closed && images.some(i => !i.complete) && Date.now() < giveUp)
    if (w.closed) return
    if (images.every(i => i.complete && i.naturalWidth > 0)) { w.print(); return }
    w.alert('The letterhead could not be loaded, so the report was not printed. Check your connection, close this window and try again.')
}
