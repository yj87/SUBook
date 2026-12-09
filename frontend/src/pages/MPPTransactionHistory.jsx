export default function M7TransactionHistory() {
  return (
    <div className="bg-[#F6F4F5] min-w-screen min-h-screen overflow-hidden">
      <div className="bg-[#7A1F3D] w-[220px] h-full absolute left-0 top-0"></div>
      <p className="text-[#FFF] font-inter text-[22px] font-bold w-[85px] h-[27px] absolute left-6 top-6">
        SUBook
      </p>
      <p className="text-[#E9C7D3] font-inter text-xs w-[66px] h-[15px] absolute left-6 top-[54px]">
        MPP Admin
      </p>
      <p className="text-[#FFF] font-inter text-sm w-[73px] h-[17px] absolute left-6 top-28">
        Dashboard
      </p>
      <div className="bg-[#5E1730] w-[220px] h-11 absolute left-0 top-[291px]"></div>
      <p className="text-[#FFF] font-inter text-sm font-semibold w-[85px] h-[17px] absolute left-6 top-40">
        My Approval
      </p>
      <p className="text-[#FFF] font-inter text-sm w-[60px] h-[17px] absolute left-6 top-52">
        Calendar
      </p>
      <p className="text-[#FFF] font-inter text-sm w-[133px] h-[17px] absolute left-6 top-64">
        Venue Management
      </p>
      <p className="text-[#FFF] font-inter text-sm w-[129px] h-[17px] absolute left-6 top-[304px]">
        Transaction History
      </p>
      <p className="text-[#FFF] font-inter text-sm w-[129px] h-[17px] absolute left-6 top-[352px]">
        Reports &amp; Analytics
      </p>
      <p className="text-[#1F1A1C] font-inter text-[28px] font-bold w-[271px] h-[34px] absolute left-[260px] top-10">
        Transaction History
      </p>
      <p className="text-[#6B6468] font-inter text-sm w-[180px] h-[17px] absolute left-[260px] top-[78px]">
        Review Transaction Record
      </p>
      <div className="flex p-[25px] flex-col items-start gap-6 rounded-xl border border-[#E1E7EF] bg-[#FFF] shadow-[01px2px0rgba(0,0,0,0.05)] w-[983px] h-[634px] absolute left-[260px] top-[129px]">
        <div className="flex justify-between items-center w-full">
          <p className="text-[#344256] font-inter text-2xl font-semibold leading-6 w-fit tracking-[-0.025em]">
            Transaction List
          </p>
          <div className="flex items-start gap-2 w-fit">
            <div className="flex flex-col items-start w-full h-full relative">
              <div className="rounded-[10px] border border-[#E1E7EF] bg-[#F8FAFC] w-80 h-10 overflow-hidden relative">
                <div className="inline-flex pr-[151px] flex-col items-start h-[17px] absolute left-[41px] top-3 overflow-hidden">
                  <p className="text-[#65758B] font-inter text-sm absolute left-0 top-0">
                    Search record...
                  </p>
                </div>
                <div className="w-[266px] h-[17px] absolute left-[31px] top-1.5 overflow-hidden"></div>
              </div>
              <div className="absolute left-3 top-3 w-4 h-4 relative">
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="w-[11px] h-[11px] absolute left-0.5 top-0.5 "
                >
                  <path
                    d="M11.3334 5.99984C11.3334 8.94536 8.94554 11.3332 6.00002 11.3332C3.0545 11.3332 0.666687 8.94536 0.666687 5.99984C0.666687 3.05432 3.0545 0.666504 6.00002 0.666504C8.94554 0.666504 11.3334 3.05432 11.3334 5.99984Z"
                    strokeWidth="1.33333"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    stroke="#65758B"
                  />
                </svg>
                <svg
                  width="5"
                  height="5"
                  viewBox="0 0 5 5"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="w-[3px] h-[3px] absolute left-[11px] top-[11px] "
                >
                  <path
                    d="M3.53335 3.53317L0.666687 0.666504"
                    strokeWidth="1.33333"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    stroke="#65758B"
                  />
                </svg>
              </div>
            </div>
            <div className="flex py-[9px] px-[13px] justify-between items-center rounded-[10px] border border-[#E1E7EF] bg-[#F8FAFC] w-40 h-10">
              <div className="flex pr-2 flex-col items-start shrink-0 w-6 h-4">
                <div className="flex flex-col justify-center items-start shrink-0 w-4 h-4 overflow-hidden">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="w-4 h-full relative "
                  >
                    <path
                      d="M14.6667 2H1.33337L6.66671 8.30667V12.6667L9.33337 14V8.30667L14.6667 2Z"
                      strokeWidth="1.33333"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      stroke="#344256"
                    />
                  </svg>
                </div>
              </div>
              <div className="flex flex-col items-center w-fit overflow-hidden">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  All Status
                </p>
              </div>
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="shrink-0 opacity-50 w-4 h-4 relative "
              >
                <g opacity="0.5">
                  <path
                    d="M4 6L8 10L12 6"
                    strokeWidth="1.33333"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    stroke="#344256"
                  />
                </g>
              </svg>
            </div>
          </div>
        </div>
        <div className="flex justify-between items-start border-b-[0.8px] border-b-[#E1E7EF] w-full">
          <div className="flex pt-3.5 pr-4 pb-3.5 pl-4 flex-col items-start w-[170px]">
            <p className="text-[#65758B] font-inter text-sm font-medium leading-5 w-fit">
              Transaction ID
            </p>
          </div>
          <div className="flex pt-3.5 pr-4 pb-3.5 pl-4 flex-col items-start w-[126px]">
            <p className="text-[#65758B] font-inter text-sm font-medium leading-5 w-fit">
              Date &amp; Time
            </p>
          </div>
          <div className="flex pt-3.5 pr-4 pb-3.5 pl-4 flex-col items-start w-[195px]">
            <p className="text-[#65758B] font-inter text-sm font-medium leading-5 w-fit">
              User Name
            </p>
          </div>
          <div className="flex pt-3.5 pr-4 pb-3.5 pl-4 flex-col items-start w-[132px]">
            <p className="text-[#65758B] font-inter text-sm font-medium leading-5 w-fit">
              Venue
            </p>
          </div>
          <div className="flex pt-3.5 pr-4 pb-3.5 pl-4 flex-col items-end w-[93px]"></div>
        </div>
        <div className="flex flex-col items-start w-full">
          <div className="flex pl-4 justify-between items-center border-b-[0.8px] border-b-[#E1E7EF] w-full">
            <div className="flex items-center gap-3 w-[130px]">
              <div className="flex flex-col items-start w-fit">
                <div className="flex flex-col items-start w-full">
                  <p className="text-[#344256] font-inter text-sm font-medium leading-5 w-fit">
                    TXN-20261112-001
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-col items-start gap-1 w-[84px]">
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  12 Nov 2026
                </p>
              </div>
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  09:14:23
                </p>
              </div>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[143px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                Siti Aminah &#40;Club&#x2F;Society&#41;
              </p>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[119px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-[277px]">
                Seminar Room 1
              </p>
            </div>
            <div className="flex py-[18px] px-4 flex-col items-end w-[62px]">
              <div className="flex justify-center items-center rounded-[10px] w-10 h-10">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="shrink-0 w-6 h-6 overflow-hidden relative "
                >
                  <path
                    d="M21 21L16.65 16.65M19 11C19 15.4183 15.4183 19 11 19C6.58172 19 3 15.4183 3 11C3 6.58172 6.58172 3 11 3C15.4183 3 19 6.58172 19 11Z"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    stroke="#1E1E1E"
                  />
                </svg>
              </div>
            </div>
          </div>
          <div className="flex pl-4 justify-between items-center border-b-[0.8px] border-b-[#E1E7EF] w-full">
            <div className="flex items-center gap-3 w-[132px]">
              <div className="flex flex-col items-start w-fit">
                <div className="flex flex-col items-start w-full">
                  <p className="text-[#344256] font-inter text-sm font-medium leading-5 w-fit">
                    TXN-20261114-042
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-col items-start gap-1 w-[84px]">
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  14 Nov 2026
                </p>
              </div>
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  11:32:05
                </p>
              </div>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[143px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                Ahmad Faiz &#40;Student&#41;
              </p>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[118px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-[89px]">
                Dance Studio
              </p>
            </div>
            <div className="flex py-[18px] px-4 flex-col items-end w-[62px]">
              <div className="flex justify-center items-center rounded-[10px] w-10 h-10">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="shrink-0 w-6 h-6 overflow-hidden relative "
                >
                  <path
                    d="M21 21L16.65 16.65M19 11C19 15.4183 15.4183 19 11 19C6.58172 19 3 15.4183 3 11C3 6.58172 6.58172 3 11 3C15.4183 3 19 6.58172 19 11Z"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    stroke="#1E1E1E"
                  />
                </svg>
              </div>
            </div>
          </div>
          <div className="flex pl-4 justify-between items-center border-b-[0.8px] border-b-[#E1E7EF] w-full">
            <div className="flex items-center gap-3 w-[130px]">
              <div className="flex flex-col items-start w-fit">
                <div className="flex flex-col items-start w-full">
                  <p className="text-[#344256] font-inter text-sm font-medium leading-5 w-fit">
                    TXN-20261115-015
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-col items-start gap-1 w-[84px]">
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  15 Nov 2026
                </p>
              </div>
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  14:05:48
                </p>
              </div>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[143px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                Tan Wei Jian &#40;Club&#x2F;Society&#41;
              </p>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[118px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                Meeting Room 1
              </p>
            </div>
            <div className="flex py-[18px] px-4 flex-col items-end w-[62px]">
              <div className="flex justify-center items-center rounded-[10px] w-10 h-10">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="shrink-0 w-6 h-6 overflow-hidden relative "
                >
                  <path
                    d="M21 21L16.65 16.65M19 11C19 15.4183 15.4183 19 11 19C6.58172 19 3 15.4183 3 11C3 6.58172 6.58172 3 11 3C15.4183 3 19 6.58172 19 11Z"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    stroke="#1E1E1E"
                  />
                </svg>
              </div>
            </div>
          </div>
          <div className="flex pl-4 justify-between items-center border-b-[0.8px] border-b-[#E1E7EF] w-full">
            <div className="flex items-center gap-3 w-[132px]">
              <div className="flex flex-col items-start w-fit">
                <div className="flex flex-col items-start w-full">
                  <p className="text-[#344256] font-inter text-sm font-medium leading-5 w-fit">
                    TXN-20261116-089
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-col items-start gap-1 w-[84px]">
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  16 Nov 2026
                </p>
              </div>
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  16:45:12
                </p>
              </div>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[143px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                Nurul Izzah &#40;Student&#41;
              </p>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[122px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                Discussion Room A
              </p>
            </div>
            <div className="flex py-[18px] px-4 flex-col items-end w-[62px]">
              <div className="flex justify-center items-center rounded-[10px] w-10 h-10">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="shrink-0 w-6 h-6 overflow-hidden relative "
                >
                  <path
                    d="M21 21L16.65 16.65M19 11C19 15.4183 15.4183 19 11 19C6.58172 19 3 15.4183 3 11C3 6.58172 6.58172 3 11 3C15.4183 3 19 6.58172 19 11Z"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    stroke="#1E1E1E"
                  />
                </svg>
              </div>
            </div>
          </div>
          <div className="flex pl-4 justify-between items-center border-b-[0.8px] border-b-[#E1E7EF] w-full">
            <div className="flex items-center gap-3 w-[132px]">
              <div className="flex flex-col items-start w-fit">
                <div className="flex flex-col items-start w-full">
                  <p className="text-[#344256] font-inter text-sm font-medium leading-5 w-fit">
                    TXN-20261118-023
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-col items-start gap-1 w-[84px]">
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  18 Nov 2026
                </p>
              </div>
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  21:10:37
                </p>
              </div>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[143px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                Chong Siew Lin &#40;Student&#41;
              </p>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[123px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                Discussion Room B
              </p>
            </div>
            <div className="flex py-[18px] px-4 flex-col items-end w-[62px]">
              <div className="flex justify-center items-center rounded-[10px] w-10 h-10">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="shrink-0 w-6 h-6 overflow-hidden relative "
                >
                  <path
                    d="M21 21L16.65 16.65M19 11C19 15.4183 15.4183 19 11 19C6.58172 19 3 15.4183 3 11C3 6.58172 6.58172 3 11 3C15.4183 3 19 6.58172 19 11Z"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    stroke="#1E1E1E"
                  />
                </svg>
              </div>
            </div>
          </div>
          <div className="flex pl-4 justify-between items-center w-full">
            <div className="flex items-center gap-3 w-[134px]">
              <div className="flex flex-col items-start w-fit">
                <div className="flex flex-col items-start w-full">
                  <p className="text-[#344256] font-inter text-sm font-medium leading-5 w-fit">
                    TXN-20261120-056
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-col items-start gap-1 w-[85px]">
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  20 Nov 2026
                </p>
              </div>
              <div className="flex items-center gap-2 w-full">
                <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                  08:22:19
                </p>
              </div>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[143px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                Muhammad Ali &#40;Student&#41;
              </p>
            </div>
            <div className="flex pt-7 pr-4 pb-7 pl-0 flex-col items-start w-[125px]">
              <p className="text-[#344256] font-inter text-sm leading-5 w-fit">
                Meeting Room 2
              </p>
            </div>
            <div className="flex pt-[18px] pr-4 pb-[18px] pl-4 flex-col items-end w-[62px]">
              <div className="flex justify-center items-center rounded-[10px] w-10 h-10">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="shrink-0 w-6 h-6 overflow-hidden relative "
                >
                  <path
                    d="M21 21L16.65 16.65M19 11C19 15.4183 15.4183 19 11 19C6.58172 19 3 15.4183 3 11C3 6.58172 6.58172 3 11 3C15.4183 3 19 6.58172 19 11Z"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    stroke="#1E1E1E"
                  />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}