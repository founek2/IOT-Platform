import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { ILocalStorage } from "client-sdk";

export class LocalStorage implements ILocalStorage {
    private path: string;

    constructor(path: string) {
        this.path = path;
    }

    private getFilePath(key: string) {
        return `${this.path}/${key}`;
    }

    getItem(key: string): string | null {
        try {
            return readFileSync(this.getFilePath(key), "utf8");
        } catch (_err) {
            return null;
        }
    }
    removeItem(key: string): void {
        try {
            rmSync(this.getFilePath(key))
        } catch {
            console.error("failed to remove " + this.getFilePath(key))
        }
    }
    setItem(key: string, value: string): void {
        writeFileSync(this.getFilePath(key), value);
    }
}
