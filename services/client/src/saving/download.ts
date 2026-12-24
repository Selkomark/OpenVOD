/** Starts downloads one after another: browsers drop some that start at the same moment */
export async function download(urls: string[]) {
  for (const url of urls) {
    const link = document.createElement('a');
    link.href = url;
    link.download = '';
    document.body.append(link);
    link.click();
    link.remove();
    await new Promise(r => setTimeout(r, 700));
  }
}
