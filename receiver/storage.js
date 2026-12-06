// LocalDrop - Alıcı kalıcı depolama katmanı (Selinay Arslan)
//
// Ne işe yarar?
//   Gelen parçaları tarayıcının kalıcı deposu IndexedDB'ye yazar.
//   Sayfa kapansa, bağlantı kopsa bile yazılan parçalar silinmez.
//
// Önemli karar: Parçalar transferId ile DEĞİL, "fileKey" ile saklanır.
//   fileKey = sha256 + ":" + size
//   Gönderici her yeni teklifte yeni bir transferId üretiyor. Aynı dosya
//   kesintiden sonra tekrar teklif edildiğinde fileKey aynı kalır, böylece
//   daha önce kaydedilen parçalar bulunur ve kalınan yerden devam edilir.
//
// İki arka uç var, ikisi de AYNI arayüzü sunar:
//   openIndexedDBStorage()  -> tarayıcıda gerçek kalıcı depo
//   createMemoryStorage()   -> Node.js testleri için bellek içi taklit
//
// Arayüz (hepsi Promise döner):
//   getFile(fileKey)                    -> kayıt veya null
//   putFile(record)                     -> kaydı yazar
//   saveChunk(fileKey, index, data)     -> parçayı yazar, yeni nextIndex döner
//   readFile(fileKey)                   -> tüm dosyayı tek Uint8Array olarak döner
//   deleteFile(fileKey)                 -> kayıt + tüm parçaları siler
//   listFiles()                         -> tüm kayıtlar
//
// saveChunk kuralı: yalnızca index === nextIndex kabul edilir. Parça ve
// nextIndex güncellemesi TEK işlemde (transaction) yazılır. Yani nextIndex
// her zaman "diske gerçekten yazılmış ilk eksik parça"dır.

(function (root) {
    "use strict";

    const DB_NAME = "localdrop-receiver";
    const DB_VERSION = 1;
    const CHUNK_SIZE = 32768;

    function fileKeyOf(size, sha256) {
        return String(sha256).toLowerCase() + ":" + size;
    }

    function storageError(code, message, cause) {
        const error = new Error(message);
        error.code = code;
        if (cause) error.cause = cause;
        return error;
    }

    function isQuotaError(error) {
        return Boolean(
            error &&
            (error.name === "QuotaExceededError" ||
                error.code === "STORAGE_QUOTA")
        );
    }

    function toError(error, fallback) {
        if (isQuotaError(error)) {
            return storageError(
                "STORAGE_QUOTA",
                "Depolama alanı doldu.",
                error
            );
        }
        return error || new Error(fallback);
    }

    // Parçaları sırasıyla tek bir Uint8Array'e yerleştirir.
    function assemble(record, chunks) {
        const out = new Uint8Array(record.size);

        for (const chunk of chunks) {
            out.set(chunk.data, chunk.chunkIndex * CHUNK_SIZE);
        }

        return out;
    }

    // ------------------------------------------------------------------
    // Gerçek IndexedDB arka ucu (tarayıcı)
    // ------------------------------------------------------------------
    function openIndexedDBStorage(idb = root.indexedDB, dbName = DB_NAME) {
        if (!idb) {
            return Promise.reject(
                new Error("Bu tarayıcıda IndexedDB kullanılamıyor.")
            );
        }

        return new Promise((resolve, reject) => {
            const request = idb.open(dbName, DB_VERSION);

            request.onupgradeneeded = () => {
                const db = request.result;

                if (!db.objectStoreNames.contains("files")) {
                    db.createObjectStore("files", { keyPath: "fileKey" });
                }

                if (!db.objectStoreNames.contains("chunks")) {
                    db.createObjectStore("chunks", {
                        keyPath: ["fileKey", "chunkIndex"]
                    });
                }
            };

            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(wrapDatabase(request.result));
        });
    }

    function wrapDatabase(db) {
        function chunkRange(fileKey) {
            return IDBKeyRange.bound(
                [fileKey, 0],
                [fileKey, Number.MAX_SAFE_INTEGER]
            );
        }

        function run(storeNames, mode, work) {
            return new Promise((resolve, reject) => {
                let result;
                let tx;

                try {
                    tx = db.transaction(storeNames, mode);
                } catch (error) {
                    reject(toError(error, "IndexedDB işlemi açılamadı."));
                    return;
                }

                // Kendi bilinçli iptalimizin nedeni (ör. sıra dışı parça)
                let failure = null;

                tx.oncomplete = () => resolve(result);
                tx.onabort = () => reject(
                    failure ||
                    toError(tx.error, "IndexedDB işlemi iptal edildi.")
                );

                try {
                    work(
                        tx,
                        value => { result = value; },
                        error => {
                            failure = error;
                            tx.abort();
                        }
                    );
                } catch (error) {
                    failure = toError(error, "IndexedDB hatası.");
                    try { tx.abort(); } catch { /* zaten kapanmış */ }
                }
            });
        }

        return {
            kind: "indexeddb",

            getFile(fileKey) {
                return run(["files"], "readonly", (tx, done) => {
                    const req = tx.objectStore("files").get(fileKey);
                    req.onsuccess = () => done(req.result || null);
                });
            },

            putFile(record) {
                return run(["files"], "readwrite", tx => {
                    tx.objectStore("files").put(record);
                });
            },

            saveChunk(fileKey, chunkIndex, data) {
                return run(["files", "chunks"], "readwrite", (tx, done, fail) => {
                    const files = tx.objectStore("files");
                    const get = files.get(fileKey);

                    get.onsuccess = () => {
                        const record = get.result;

                        if (!record) {
                            fail(storageError("NOT_FOUND", "Dosya kaydı bulunamadı."));
                            return;
                        }

                        if (chunkIndex !== record.nextIndex) {
                            fail(storageError(
                                "OUT_OF_ORDER",
                                "Beklenen parça " + record.nextIndex +
                                ", gelen " + chunkIndex + "."
                            ));
                            return;
                        }

                        tx.objectStore("chunks").put({
                            fileKey,
                            chunkIndex,
                            data
                        });

                        record.nextIndex = chunkIndex + 1;
                        record.updatedAt = Date.now();
                        files.put(record);

                        done(record.nextIndex);
                    };
                });
            },

            readFile(fileKey) {
                return run(["files", "chunks"], "readonly", (tx, done, fail) => {
                    const fileReq = tx.objectStore("files").get(fileKey);

                    fileReq.onsuccess = () => {
                        const record = fileReq.result;

                        if (!record) {
                            fail(storageError("NOT_FOUND", "Dosya kaydı bulunamadı."));
                            return;
                        }

                        const chunkReq = tx
                            .objectStore("chunks")
                            .getAll(chunkRange(fileKey));

                        chunkReq.onsuccess = () => {
                            done(assemble(record, chunkReq.result));
                        };
                    };
                });
            },

            deleteFile(fileKey) {
                return run(["files", "chunks"], "readwrite", tx => {
                    tx.objectStore("chunks").delete(chunkRange(fileKey));
                    tx.objectStore("files").delete(fileKey);
                });
            },

            listFiles() {
                return run(["files"], "readonly", (tx, done) => {
                    const req = tx.objectStore("files").getAll();
                    req.onsuccess = () => done(req.result);
                });
            },

            close() {
                db.close();
            }
        };
    }

    // ------------------------------------------------------------------
    // Bellek içi arka uç (Node.js testleri)
    // quotaBytes verilirse, sınır aşıldığında QuotaExceededError taklit eder.
    // saveDelayMs verilirse, kaydı geciktirir (ACK'nin kayıttan SONRA
    // gittiğini test etmek için).
    // ------------------------------------------------------------------
    function createMemoryStorage(options = {}) {
        const files = new Map();
        const chunks = new Map();
        const quotaBytes = options.quotaBytes ?? Infinity;
        const saveDelayMs = options.saveDelayMs ?? 0;
        let usedBytes = 0;

        const clone = value => (value ? structuredClone(value) : null);
        const key = (fileKey, i) => fileKey + "#" + i;
        const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

        return {
            kind: "memory",

            async getFile(fileKey) {
                return clone(files.get(fileKey));
            },

            async putFile(record) {
                files.set(record.fileKey, clone(record));
            },

            async saveChunk(fileKey, chunkIndex, data) {
                if (saveDelayMs) await wait(saveDelayMs);

                const record = files.get(fileKey);

                if (!record) {
                    throw storageError("NOT_FOUND", "Dosya kaydı bulunamadı.");
                }

                if (chunkIndex !== record.nextIndex) {
                    throw storageError(
                        "OUT_OF_ORDER",
                        "Beklenen parça " + record.nextIndex +
                        ", gelen " + chunkIndex + "."
                    );
                }

                if (usedBytes + data.length > quotaBytes) {
                    const error = new Error("Quota exceeded");
                    error.name = "QuotaExceededError";
                    throw toError(error);
                }

                usedBytes += data.length;
                chunks.set(key(fileKey, chunkIndex), new Uint8Array(data));
                record.nextIndex = chunkIndex + 1;
                record.updatedAt = Date.now();

                return record.nextIndex;
            },

            async readFile(fileKey) {
                const record = files.get(fileKey);

                if (!record) {
                    throw storageError("NOT_FOUND", "Dosya kaydı bulunamadı.");
                }

                const list = [];

                for (let i = 0; i < record.nextIndex; i++) {
                    const data = chunks.get(key(fileKey, i));
                    if (data) list.push({ chunkIndex: i, data });
                }

                return assemble(record, list);
            },

            async deleteFile(fileKey) {
                const record = files.get(fileKey);

                if (record) {
                    for (let i = 0; i < record.totalChunks; i++) {
                        const data = chunks.get(key(fileKey, i));
                        if (data) {
                            usedBytes -= data.length;
                            chunks.delete(key(fileKey, i));
                        }
                    }
                }

                files.delete(fileKey);
            },

            async listFiles() {
                return [...files.values()].map(clone);
            },

            close() {}
        };
    }

    const api = {
        DB_NAME,
        CHUNK_SIZE,
        fileKeyOf,
        isQuotaError,
        openIndexedDBStorage,
        createMemoryStorage
    };

    root.LocalDropReceiverStorage = api;

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    }
})(globalThis);
