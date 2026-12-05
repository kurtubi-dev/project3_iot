# Irigate AI Service (Python + FastAPI)

Service terpisah untuk prediksi Early Warning System (EWS) dan rekomendasi bukaan pintu irigasi.

## Cara Menjalankan

```powershell
cd ai-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn main:app --reload --port 8000
```

Pastikan `AI_SERVICE_API_KEY` di `ai-service/.env` sama dengan di `backend/.env`.
