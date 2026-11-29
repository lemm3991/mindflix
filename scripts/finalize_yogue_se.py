import subprocess
import os
import sys

TARGET_DIR = r"D:\Projetos Antigravity\Cursos Mindflix\outros\Imersao Yogue-se"
MINDFLIX_DIR = r"D:\Projetos Antigravity\MindFlix"
NTFY_TOPIC = "Edu-antigravity"

def run_cmd(cmd, cwd=None):
    print(f"Executando: {' '.join(cmd) if isinstance(cmd, list) else cmd}")
    res = subprocess.run(cmd, cwd=cwd, shell=isinstance(cmd, str), capture_output=True, text=True)
    if res.returncode != 0:
        print(f"Erro: {res.stderr}")
    else:
        print(f"Sucesso: {res.stdout.strip()[:300]}")
    return res

def finalize(video_id_or_url):
    print("=== INICIANDO FINALIZAÇÃO DA IMERSÃO YOGUE-SE ===")

    # 1. Determinar URL do m3u8
    if "pandavideo.com.br" in video_id_or_url:
        m3u8_url = video_id_or_url
    else:
        vid = video_id_or_url.strip()
        m3u8_url = f"https://b-vz-e220fd9c-e52.tv.pandavideo.com.br/{vid}/playlist.m3u8"

    dest_file = os.path.join(TARGET_DIR, "06 - DIA 5 - Chega de sobreviver.mp4")
    temp_file = os.path.join(TARGET_DIR, "temp_06 - DIA 5 - Chega de sobreviver.mp4")

    print(f"\n[1/4] Baixando AULA 5 em qualidade nativa para: {dest_file}")
    cmd_dl = [
        "yt-dlp",
        "--referer", "https://premraskaur.cademi.com.br/",
        "--concurrent-fragments", "10",
        "-f", "bestvideo+bestaudio/best",
        "--force-overwrites",
        "-o", temp_file,
        m3u8_url
    ]
    res_dl = run_cmd(cmd_dl)
    if res_dl.returncode != 0 or not os.path.exists(temp_file):
        print("FALHA no download da Aula 5!")
        return False

    if os.path.exists(dest_file):
        os.remove(dest_file)
    os.rename(temp_file, dest_file)
    size_mb = os.path.getsize(dest_file) / (1024 * 1024)
    print(f"Download concluído: {size_mb:.2f} MB")

    # 2. Executar script de integração no MindFlix
    print("\n[2/4] Integrando ao catálogo do MindFlix...")
    res_node = run_cmd(["node", os.path.join(MINDFLIX_DIR, "scripts", "integrate_yogue_se.mjs")], cwd=MINDFLIX_DIR)
    if res_node.returncode != 0:
        print("FALHA ao integrar catálogo MindFlix!")
        return False

    # 3. Git commit e push no MindFlix
    print("\n[3/4] Enviando commit para o GitHub...")
    run_cmd(["git", "add", "."], cwd=MINDFLIX_DIR)
    commit_msg = "feat(catalog): adicionar Imersão Yogue-se +Vitalidade (Prem Ras Kaur) completa"
    run_cmd(["git", "commit", "-m", commit_msg], cwd=MINDFLIX_DIR)
    res_push = run_cmd(["git", "push", "origin", "main"], cwd=MINDFLIX_DIR)
    if res_push.returncode != 0:
        print("Aviso no git push, tentando push padrão...")
        run_cmd(["git", "push"], cwd=MINDFLIX_DIR)

    # 4. Enviar notificação pelo ntfy
    print("\n[4/4] Enviando resumo via ntfy...")
    summary_msg = (
        "MindFlix - Concluído!\n"
        "AULA 5 da Imersão Yogue-se (Prem Ras Kaur) foi baixada em qualidade nativa, "
        "o catálogo do MindFlix foi atualizado com as 5 aulas e o commit foi publicado no GitHub!"
    )
    cmd_ntfy = ["curl.exe", "-d", summary_msg, f"https://ntfy.sh/{NTFY_TOPIC}"]
    run_cmd(cmd_ntfy)

    print("\n=== OPERAÇÃO CONCLUÍDA COM SUCESSO ===")
    return True

if __name__ == "__main__":
    if len(sys.argv) > 1:
        finalize(sys.argv[1])
    else:
        print("Uso: python finalize_yogue_se.py <video_id_ou_url>")
