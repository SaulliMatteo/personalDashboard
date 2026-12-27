//! L'estensione del browser che arriva con l'installer. Il browser legge un'estensione caricata a mano dalla sua cartella
//! a ogni avvio, quindi non può stare tra i file dell'app (su macOS è dentro l'app, e un aggiornamento la sposterebbe):
//! si copia in `<dati dell'app>/estensione/Estensione Carrello`, un percorso che non cambia più.

use std::collections::HashSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

const MANIFEST: &str = "manifest.json";
/// Segnaposto della cartella nel repository: non fa parte dell'estensione.
const PLACEHOLDER: &str = "LEGGIMI.txt";

fn version(dir: &Path) -> Option<String> {
    let json: serde_json::Value = serde_json::from_slice(&fs::read(dir.join(MANIFEST)).ok()?).ok()?;
    json.get("version")?.as_str().map(str::to_owned)
}

/// I file di una cartella, come percorsi relativi. I collegamenti simbolici si saltano.
fn files(dir: &Path) -> io::Result<Vec<PathBuf>> {
    fn walk(root: &Path, dir: &Path, out: &mut Vec<PathBuf>) -> io::Result<()> {
        for entry in fs::read_dir(dir)? {
            let entry = entry?;
            let kind = entry.file_type()?;
            if kind.is_dir() {
                walk(root, &entry.path(), out)?;
            } else if kind.is_file() {
                out.extend(entry.path().strip_prefix(root).map(Path::to_path_buf));
            }
        }
        Ok(())
    }
    let mut out = Vec::new();
    walk(dir, dir, &mut out)?;
    Ok(out)
}

/// Copia sopra a ciò che c'è, il manifest per ultimo, e poi toglie i file che non servono più: in nessun momento la
/// cartella sparisce sotto al browser. Errore se in `source` l'estensione non è stata costruita.
pub fn install(source: &Path, target: &Path) -> io::Result<()> {
    if version(source).is_none() {
        return Err(io::Error::new(io::ErrorKind::NotFound, "estensione non costruita"));
    }
    let mut list: Vec<PathBuf> = files(source)?.into_iter().filter(|f| f != Path::new(PLACEHOLDER)).collect();
    list.sort_by_key(|f| f == Path::new(MANIFEST));
    for file in &list {
        let to = target.join(file);
        if let Some(parent) = to.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::copy(source.join(file), to)?;
    }
    let keep: HashSet<&PathBuf> = list.iter().collect();
    for old in files(target)?.iter().filter(|f| !keep.contains(f)) {
        fs::remove_file(target.join(old))?;
    }
    Ok(())
}

/// Dopo un aggiornamento dell'app: solo se l'utente l'aveva già preparata e la versione è diversa.
pub fn refresh(source: &Path, target: &Path) -> io::Result<bool> {
    let (Some(new), Some(old)) = (version(source), version(target)) else {
        return Ok(false);
    };
    if new == old {
        return Ok(false);
    }
    install(source, target).map(|()| true)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Temp(PathBuf);
    impl Temp {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("pd-estensione-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
        fn write(&self, file: &str, text: &str) {
            let path = self.0.join(file);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, text).unwrap();
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn built(name: &str, version: &str) -> Temp {
        let t = Temp::new(name);
        t.write(PLACEHOLDER, "x");
        t.write("finestra/index.html", version);
        t.write(MANIFEST, &format!("{{\"version\":\"{version}\"}}"));
        t
    }

    #[test]
    fn copia_senza_segnaposto_e_toglie_i_file_vecchi() {
        let (source, dest) = (built("a", "1.0.0"), Temp::new("b"));
        let target = dest.0.join("Estensione Carrello");
        install(&source.0, &target).unwrap();
        fs::write(target.join("vecchio.js"), "x").unwrap();
        install(&source.0, &target).unwrap();
        let mut list = files(&target).unwrap();
        list.sort();
        assert_eq!(list, [Path::new("finestra").join("index.html"), PathBuf::from(MANIFEST)]);
    }

    #[test]
    fn non_costruita_errore_e_niente_toccato() {
        let (source, dest) = (Temp::new("c"), built("d", "1.0.0"));
        source.write(PLACEHOLDER, "x");
        assert!(install(&source.0, &dest.0).is_err());
        assert_eq!(version(&dest.0).as_deref(), Some("1.0.0"));
        assert!(!refresh(&source.0, &dest.0).unwrap());
    }

    #[test]
    fn si_aggiorna_da_sola_solo_se_c_era_ed_e_diversa() {
        let (new, dest) = (built("e", "2.0.0"), built("f", "1.0.0"));
        assert!(refresh(&new.0, &dest.0).unwrap());
        assert_eq!(fs::read_to_string(dest.0.join("finestra/index.html")).unwrap(), "2.0.0");
        assert!(!refresh(&new.0, &dest.0).unwrap());
        let never = dest.0.join("mai preparata");
        assert!(!refresh(&new.0, &never).unwrap());
        assert!(!never.exists());
    }
}
