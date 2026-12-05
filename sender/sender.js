
const CHUNK_SIZE = 32768;
const MAX_SIZE = 100 * 1024 * 1024;
const active = new WeakSet();

// Kapanma ve zaman aşımında da dinleyicileri kaldır.
function waitEvent(channel, type, accept, ms = 30000) {
    return new Promise((resolve, reject) => {
        const finish = error => {
            clearTimeout(timer);
            channel.removeEventListener(type, check);
            channel.removeEventListener('close', closed);
            if (error) reject(error);
            else resolve();
        };
        const check = event => { if (accept(event)) finish(); };
        const closed = () => finish(new Error('Kanal kapandı.'));
        const timer = setTimeout(() => finish(new Error('Zaman aşımı: ' + type)), ms);
        channel.addEventListener(type, check);
        channel.addEventListener('close', closed);
        if (channel.readyState !== 'open') closed();
    });
}

async function sendFile(file, channel, startIndex = 0, onProgress = () => {}) {
    if (!file || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > MAX_SIZE)
        throw new Error('1 bayt ile 100 MiB arasında bir dosya seçin.');
    const count = Math.ceil(file.size / CHUNK_SIZE);
    if (!Number.isInteger(startIndex) || startIndex < 0 || startIndex > count)
        throw new Error('Geçersiz başlangıç parçası.');
    if (channel?.readyState !== 'open' || active.has(channel))
        throw new Error('Kanal kapalı veya meşgul.');
    active.add(channel);
    try {
        const id = crypto.randomUUID();
        let waits = 0, peak = 0, started;
        channel.bufferedAmountLowThreshold = 256 * 1024;
        channel.send(JSON.stringify({type:'TMP_START', id, name:file.name,
            size:file.size, startIndex}));
        for (let i = startIndex; i < count; i++) {
            const chunk = await file.slice(i * CHUNK_SIZE, (i+1) * CHUNK_SIZE).arrayBuffer();
            if (channel.bufferedAmount > 1024 * 1024) {
                waits++;
                await waitEvent(channel, 'bufferedamountlow', () => true);
            }
            if (channel.readyState !== 'open') throw new Error('Bağlantı kesildi.');
            started ??= performance.now();
            channel.send(chunk);
            peak = Math.max(peak, channel.bufferedAmount);
            onProgress(i+1, count);
        }
        channel.send(JSON.stringify({type:'TMP_END', id}));
        // RTCDataChannel mesajları sonraki olay döngüsünde teslim edilir.
        await waitEvent(channel, 'message', event => {
            try {
                const m = JSON.parse(event.data);
                return m?.type === 'TMP_RECEIVED' && m.id === id && m.size === file.size;
            } catch { return false; }
        });
        const seconds = started == null ? 0 : (performance.now()-started)/1000;
        const bytes = Math.max(0, file.size - startIndex * CHUNK_SIZE);
        return {seconds, bytes, waits, peak, mbps:seconds ? bytes*8/seconds/1e6 : 0};
    } finally {
        active.delete(channel);
    }
}

// Yalnızca test için bellekte alım. Eksik ön ekle tam dosya üretmez.
function attachReceiver(channel) {
    let info, chunks = [], size = 0, url;
    const link = document.getElementById('download');
    channel.binaryType = 'arraybuffer';
    channel.onmessage = ({data}) => {
        try {
            if (data instanceof ArrayBuffer) {
                if (!info || !data.byteLength || data.byteLength !== Math.min(CHUNK_SIZE, info.size-size))
                    throw new Error('Beklenmeyen parça.');
                chunks.push(data);
                size += data.byteLength;
                return;
            }
            const m = JSON.parse(data);
            if (m.type === 'MESSAGE') return log('Alınan mesaj: ' + m.text);
            if (m.type === 'TMP_START') {
                if (!Number.isSafeInteger(m.size) || m.size < 1 || m.size > MAX_SIZE ||
                    m.startIndex !== 0 || typeof m.name !== 'string' || typeof m.id !== 'string')
                    throw new Error('Geçersiz dosya veya kayıtlı ön ek yok.');
                if (url) URL.revokeObjectURL(url);
                link.hidden = true;
                info = m;
                chunks = [];
                size = 0;
                log('Dosya: ' + m.name);
            } else if (m.type === 'TMP_END') {
                if (!info || m.id !== info.id || size !== info.size)
                    throw new Error('Dosya eksik.');
                url = URL.createObjectURL(new Blob(chunks));
                link.href = url;
                link.download = info.name;
                link.hidden = false;
                log('Alınan parça: ' + chunks.length + ' | Boyut: ' + size + ' bayt');
                channel.send(JSON.stringify({type:'TMP_RECEIVED', id:m.id, size}));
                info = null;
                chunks = [];
            }
        } catch (e) {
            log('Alıcı hatası: ' + e.message);
        }
    };
}

async function sendSelected() {
    const file = document.getElementById('fileInput').files[0];
    const update = (n, total) => {
        const p = Math.floor(100*n/total);
        document.getElementById('progress').value = p;
        document.getElementById('percentage').textContent = '%' + p;
    };
    fileButton.disabled = true;
    update(0,1);
    try {
        const r = await sendFile(file, dataChannel, 0, update);
        log('Test alıcısı boyutu doğruladı: ' + file.name);
        log('Dosya boyutu: ' + (r.bytes/1048576).toFixed(2) + ' MiB');
        log('Aktarım süresi: ' + r.seconds.toFixed(4) + ' s | Hız: ' + r.mbps.toFixed(2) + ' Mbps');
        log('Kuyruk bekleme sayısı: ' + r.waits + ' | En yüksek kuyruk: ' + r.peak + ' bayt');
    } catch (e) { log(e.message); }
    finally { fileButton.disabled = dataChannel?.readyState !== 'open'; }
}
fileButton.addEventListener('click', sendSelected);
