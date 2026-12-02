/* MTB Zeitmessung - Upload nach Google Drive */
const SECRET = 'HIER-EIGENES-GEHEIMNIS-EINTRAGEN';

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.secret !== SECRET) return out({ ok: false, error: 'secret' });
    const root = DriveApp.getFolderById(d.folder);
    const name = String(d.device || 'Geraet').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
    const it = root.getFoldersByName(name);
    const dir = it.hasNext() ? it.next() : root.createFolder(name);
    d.files.forEach(function (f) {
      const fi = dir.getFilesByName(f.name);
      if (fi.hasNext()) fi.next().setContent(f.content);
      else dir.createFile(f.name, f.content, f.mime || MimeType.PLAIN_TEXT);
    });
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}
function doGet() { return out({ ok: true, info: 'MTB Zeitmessung Upload' }); }
function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
