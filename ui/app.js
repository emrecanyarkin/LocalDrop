
const fileInput = document.getElementById("fileInput");
const selectButton = document.querySelector(".select-button");
const selectedFile = document.getElementById("selectedFile");
const sendButton = document.querySelector(".send-button");

const fileName = selectedFile.querySelector(".file-name");
const fileMeta = selectedFile.querySelector(".file-meta");
const removeButton = selectedFile.querySelector(".remove-file");

const MAX_FILE_SIZE = 100 * 1024 * 1024;

function formatFileSize(bytes) {
    if (bytes < 1024) {
        return bytes + " Bytes";
    }

    if (bytes < 1024 * 1024) {
        return (bytes / 1024).toFixed(2) + " KB";
    }

    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

function clearSelectedFile() {
    fileInput.value = "";
    fileName.textContent = "Henüz dosya seçilmedi.";
    fileMeta.textContent = "";
    removeButton.hidden = true;
    sendButton.disabled = true;
}

selectButton.addEventListener("click", () => {
    fileInput.click();
});

fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];

    if (!file) {
        return;
    }

    if (file.size === 0) {
        alert("Boş dosyalar gönderilemez.");
        clearSelectedFile();
        return;
    }

    if (file.size > MAX_FILE_SIZE) {
        alert("Dosya boyutu 100 MiB sınırını aşıyor.");
        clearSelectedFile();
        return;
    }

    fileName.textContent = file.name;
    fileMeta.textContent =
        `${formatFileSize(file.size)} · ${file.type || "Tür bilinmiyor"}`;

    removeButton.hidden = false;
    sendButton.disabled = false;
});

removeButton.addEventListener("click", () => {
    clearSelectedFile();
});
