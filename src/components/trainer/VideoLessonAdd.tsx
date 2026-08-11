'use client';

import React, { useState, useRef } from 'react';

export default function VideoLessonAdd() {
  const [source, setSource] = useState<'youtube' | 'bunny'>('youtube');
  const [youtubeLink, setYoutubeLink] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setMessage(null);
    setUploadProgress(0);

    if (source === 'youtube') {
      if (!youtubeLink) {
        setMessage({ text: 'الرجاء إدخال رابط يوتيوب صالح', type: 'error' });
        setIsLoading(false);
        return;
      }
      // Simulate saving YouTube link to backend
      setTimeout(() => {
        setMessage({ text: 'تمت إضافة الرابط بنجاح', type: 'success' });
        setIsLoading(false);
      }, 1000);
    } else {
      if (!file) {
        setMessage({ text: 'الرجاء اختيار ملف فيديو أولاً', type: 'error' });
        setIsLoading(false);
        return;
      }

      // We use XMLHttpRequest here to easily track upload progress 
      // (fetch does not support upload progress tracking natively yet)
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title || file.name);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/trainer/videos/upload', true);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percentComplete = Math.round((event.loaded / event.total) * 100);
          setUploadProgress(percentComplete);
        }
      };

      xhr.onload = () => {
        setIsLoading(false);
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const res = JSON.parse(xhr.responseText);
            setMessage({ text: `تم رفع الفيديو بنجاح! معرف الفيديو: ${res.videoId}`, type: 'success' });
            setFile(null);
            setTitle('');
          } catch (err) {
            setMessage({ text: 'تم الرفع بنجاح ولكن حدث خطأ في الاستجابة.', type: 'error' });
          }
        } else {
          try {
            const res = JSON.parse(xhr.responseText);
            setMessage({ text: res.error || 'فشل في رفع الفيديو.', type: 'error' });
          } catch (err) {
            setMessage({ text: 'حدث خطأ أثناء الرفع.', type: 'error' });
          }
        }
      };

      xhr.onerror = () => {
        setMessage({ text: 'حدث خطأ في الاتصال بالخادم.', type: 'error' });
        setIsLoading(false);
      };

      xhr.send(formData);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-6 bg-white shadow-lg rounded-xl border border-gray-100" dir="rtl">
      <h2 className="text-2xl font-bold mb-6 text-gray-800">إضافة درس فيديو</h2>

      <div className="flex gap-6 mb-8">
        <label className="flex items-center gap-2 cursor-pointer group">
          <input
            type="radio"
            name="source"
            value="youtube"
            checked={source === 'youtube'}
            onChange={() => setSource('youtube')}
            className="w-5 h-5 text-blue-600 focus:ring-blue-500 border-gray-300"
          />
          <span className={`font-medium transition-colors ${source === 'youtube' ? 'text-blue-700' : 'text-gray-600 group-hover:text-blue-500'}`}>
            إضافة رابط يوتيوب
          </span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer group">
          <input
            type="radio"
            name="source"
            value="bunny"
            checked={source === 'bunny'}
            onChange={() => setSource('bunny')}
            className="w-5 h-5 text-blue-600 focus:ring-blue-500 border-gray-300"
          />
          <span className={`font-medium transition-colors ${source === 'bunny' ? 'text-blue-700' : 'text-gray-600 group-hover:text-blue-500'}`}>
            رفع فيديو على المنصة
          </span>
        </label>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {source === 'youtube' ? (
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-gray-700">
              رابط يوتيوب
            </label>
            <input
              type="url"
              value={youtubeLink}
              onChange={(e) => setYoutubeLink(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full border border-gray-300 rounded-lg p-3 text-left focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all shadow-sm"
              dir="ltr"
            />
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-gray-700">
                عنوان الفيديو (اختياري)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="أدخل عنوان الفيديو"
                className="w-full border border-gray-300 rounded-lg p-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all shadow-sm"
              />
            </div>
            
            <div
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-all ${file ? 'border-blue-400 bg-blue-50' : 'border-gray-300 hover:border-blue-500 hover:bg-gray-50'}`}
            >
              <input
                type="file"
                ref={fileInputRef}
                accept="video/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex flex-col items-center gap-3">
                <svg className={`w-12 h-12 ${file ? 'text-blue-500' : 'text-gray-400'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                {file ? (
                  <div className="text-blue-700 font-medium">
                    تم اختيار: {file.name} ({(file.size / (1024 * 1024)).toFixed(2)} MB)
                  </div>
                ) : (
                  <div className="text-gray-600 font-medium">
                    اسحب وأفلت الفيديو هنا، أو اضغط للاختيار
                  </div>
                )}
                <span className="text-xs text-gray-400">يدعم صيغ MP4, MOV, AVI</span>
              </div>
            </div>

            {isLoading && uploadProgress > 0 && (
              <div className="w-full space-y-2 mt-4">
                <div className="flex justify-between text-sm text-gray-600 font-medium">
                  <span>جاري الرفع...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden">
                  <div
                    className="bg-blue-600 h-3 rounded-full transition-all duration-300 ease-out"
                    style={{ width: `${uploadProgress}%` }}
                  ></div>
                </div>
              </div>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={isLoading || (source === 'bunny' && !file) || (source === 'youtube' && !youtubeLink)}
          className="w-full bg-blue-600 text-white font-bold py-3 px-4 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md mt-4"
        >
          {isLoading ? 'جاري المعالجة...' : 'إضافة الدرس'}
        </button>
      </form>
      
      {message && (
        <div className={`mt-6 p-4 rounded-lg text-sm font-medium border ${message.type === 'success' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
          {message.text}
        </div>
      )}
    </div>
  );
}
