using Core.Librarys;
using Core.Librarys.SQLite;
using Core.Servicers.Interfaces;
using System;
using System.Threading;

namespace Core.Servicers.Instances
{
    /// <summary>
    /// 数据库上下文管理。
    /// 写：同一时间只允许一个写上下文，写锁在上下文 Dispose 时归还（调用方都通过 using 使用）。
    /// 读：不做应用层加锁，并发读写交给 SQLite 自身的文件锁和 BusyTimeout 处理。
    /// </summary>
    public class Database : IDatabase
    {
        /// <summary>
        /// 等待写锁的最长时间
        /// </summary>
        private static readonly TimeSpan _writeWaitTimeout = TimeSpan.FromSeconds(60);

        private readonly SemaphoreSlim _writeLock = new SemaphoreSlim(1, 1);

        public TaiDbContext GetReaderContext()
        {
            return new TaiDbContext();
        }

        public TaiDbContext GetWriterContext()
        {
            bool acquired = _writeLock.Wait(_writeWaitTimeout);
            if (!acquired)
            {
                //  理论上不会发生（写操作都很短），兜底：不持有应用层写锁继续执行，由 SQLite BusyTimeout 保证串行
                Logger.Warn($"等待数据库写锁超时（{_writeWaitTimeout.TotalSeconds}s），将不加锁继续写入");
            }

            try
            {
                var db = new TaiDbContext();
                if (acquired)
                {
                    db.OnDisposed = () => _writeLock.Release();
                }
                return db;
            }
            catch
            {
                if (acquired)
                {
                    _writeLock.Release();
                }
                throw;
            }
        }

        /// <summary>
        /// 保留以兼容旧调用：写锁已改为在写上下文 Dispose 时自动归还
        /// </summary>
        public void CloseWriter()
        {
        }
    }
}
