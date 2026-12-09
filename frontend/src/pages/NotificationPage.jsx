export default function Notifications() {
  return (
    <div className="flex min-h-[800px] flex-col items-start bg-[#F6F4F5] min-w-screen min-h-screen overflow-hidden">
      <div className="w-full h-16 relative">
        <div className="border border-[#E3DEE0] bg-[#FFF] w-full h-16 absolute left-0 top-0"></div>
        <p className="text-[#7A1F3D] font-inter text-[22px] font-bold w-[85px] h-[27px] absolute left-[60px] top-5">
          SUBook
        </p>
        <p className="text-[#1F1A1C] font-inter text-sm w-[73px] h-[17px] absolute left-[225px] top-[23px]">
          Dashboard
        </p>
        <div className="flex justify-end items-center gap-[7px] w-[138px] h-6 absolute left-[332px] top-[19px]">
          <p className="text-[#1F1A1C] font-inter text-sm w-28 h-[17px]">
            Venue &amp; Booking{" "}
          </p>
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="shrink-0 w-6 h-6 overflow-hidden relative "
          >
            <path d="M12 15L7 10H17L12 15Z" fill="#1D1B20" />
          </svg>
        </div>
        <div className="flex pr-[57px] items-center gap-3 w-[138px] h-6 absolute left-[502px] top-[19px]">
          <p className="text-[#1F1A1C] font-inter text-sm w-[45px] h-[17px]">
            Events
          </p>
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="shrink-0 w-6 h-6 overflow-hidden relative "
          >
            <path d="M12 15L7 10H17L12 15Z" fill="#1D1B20" />
          </svg>
        </div>
        <button className="cursor-pointer text-nowrap flex justify-center items-center gap-4 w-[138px] h-6 absolute left-[613px] top-[19px]">
          <p className="text-[#1F1A1C] font-inter text-sm w-[101px] h-[17px]">
            Help &amp; Support
          </p>
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="shrink-0 w-6 h-6 overflow-hidden relative "
          >
            <path d="M12 15L7 10H17L12 15Z" fill="#1D1B20" />
          </svg>
        </button>
        <div className="flex flex-col items-start w-[124px] absolute left-[1109px] top-[15px]">
          <div className="flex py-2.5 px-0 items-center rounded-lg bg-[#7A1F3D] w-full">
            <p className="text-[#FFF] font-inter text-[13px] font-semibold w-[100px] text-center">
              Club Rep
            </p>
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-4 h-4 overflow-hidden relative "
            >
              <path
                d="M7.58731 11.379C7.63319 11.4234 7.69457 11.4597 7.76617 11.4848C7.83778 11.5099 7.91745 11.523 7.99835 11.523C8.07924 11.523 8.15892 11.5099 8.23052 11.4848C8.30212 11.4597 8.3635 11.4234 8.40938 11.379L12.9097 7.04593C12.9618 6.99595 12.9924 6.93741 12.9981 6.87667C13.0037 6.81594 12.9843 6.75532 12.942 6.70142C12.8996 6.64751 12.8359 6.60237 12.7577 6.57091C12.6796 6.53945 12.59 6.52287 12.4987 6.52296H3.49799C3.40691 6.52322 3.31765 6.54001 3.23981 6.57155C3.16198 6.60309 3.09851 6.64817 3.05624 6.70195C3.01397 6.75573 2.9945 6.81618 2.99991 6.87678C3.00532 6.93739 3.03542 6.99587 3.08696 7.04593L7.58731 11.379Z"
                fill="white"
              />
            </svg>
          </div>
        </div>
        <p className="text-[#7A1F3D] font-inter text-sm font-bold w-[89px] h-[17px] absolute left-[766px] top-[23px]">
          Notifications
        </p>
        <div className="w-[89px] h-[3px] absolute left-[766px] top-[61px]"></div>
      </div>
      <div className="flex pt-7 pr-[60px] pb-12 pl-[60px] flex-col items-start gap-6 w-full overflow-hidden">
        <div className="flex flex-col items-start gap-[5px] w-full overflow-hidden">
          <p className="text-[#1F1A1C] font-inter text-[28px] font-bold leading-[34px] w-fit">
            Notifications
          </p>
          <p className="text-[#6B6468] font-inter text-sm leading-5 w-fit">
            Stay up to date with your venue bookings and event activity.
          </p>
        </div>
        <div className="flex flex-col items-start rounded-xl border border-[#E3DEE0] bg-[#FFF] w-full overflow-hidden">
          <div className="flex py-[13px] px-6 justify-between items-center bg-[rgba(122,31,61,0.21)] w-full overflow-hidden">
            <p className="text-[#1F1A1C] font-inter text-base font-semibold leading-[22px] w-fit">
              Inbox
            </p>
            <div className="flex py-1 px-2.5 items-center rounded-[99px] w-fit overflow-hidden">
              <p className="text-[#7A1F3D] font-inter text-xs font-semibold leading-4 w-fit">
                1 unread
              </p>
            </div>
          </div>
          <div className="flex py-[19px] px-6 items-center gap-4 bg-[#FFF] w-full overflow-hidden">
            <div className="flex justify-center items-center rounded-[10px] w-11 h-11 overflow-hidden">
              <svg
                width="22"
                height="22"
                viewBox="0 0 22 22"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="shrink-0 w-[22px] h-[22px] overflow-hidden relative "
              >
                <path
                  d="M10.0833 11.9166H11V15.5833M14.6667 1.83325V4.58325M2.75 8.24992H19.25M7.33333 1.83325V4.58325M4.58333 2.74992H17.4167C18.4292 2.74992 19.25 3.57073 19.25 4.58325V17.4166C19.25 18.4291 18.4292 19.2499 17.4167 19.2499H4.58333C3.57081 19.2499 2.75 18.4291 2.75 17.4166V4.58325C2.75 3.57073 3.57081 2.74992 4.58333 2.74992Z"
                  strokeWidth="1.83333"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  stroke="black"
                />
              </svg>
            </div>
            <div className="flex flex-col items-start gap-[5px] w-full overflow-hidden">
              <div className="flex items-center gap-2.5 w-fit overflow-hidden">
                <p className="text-[#1F1A1C] font-inter text-base font-bold leading-[22px] w-fit">
                  Booking is under review
                </p>
                <div className="flex py-1 px-2.5 items-center rounded-[99px] bg-[#7A1F3D] w-fit overflow-hidden">
                  <p className="text-[#FFF] font-inter text-xs font-semibold leading-4 w-fit">
                    Unread
                  </p>
                </div>
              </div>
              <p className="text-[#6B6468] font-inter text-sm leading-5 w-full">
                MPP is reviewing your Seminar Hall booking for Tech Talk: AI in
                Industry.
              </p>
            </div>
            <div className="flex flex-col items-end gap-1 w-fit overflow-hidden">
              <p className="text-[#6B6468] font-inter text-[13px] leading-[18px] w-fit">
                Latest update
              </p>
              <div className="flex items-center gap-1 w-fit overflow-hidden">
                <p className="text-[#7A1F3D] font-inter text-[13px] font-semibold leading-[18px] w-fit">
                  View details
                </p>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="w-4 h-4 overflow-hidden relative "
                >
                  <path
                    d="M6 12L10 8L6 4"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    stroke="#7A1F3D"
                  />
                </svg>
              </div>
            </div>
          </div>
          <div className="bg-[#E3DEE0] w-full h-px"></div>
          <div className="flex py-[19px] px-6 items-center gap-4 w-full overflow-hidden">
            <div className="flex justify-center items-center rounded-[10px] w-11 h-11 overflow-hidden">
              <svg
                width="22"
                height="22"
                viewBox="0 0 22 22"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="shrink-0 w-[22px] h-[22px] overflow-hidden relative "
              >
                <path
                  d="M10.9997 5.49992V10.9999L14.6663 12.8333M20.1663 10.9999C20.1663 16.0625 16.0623 20.1666 10.9997 20.1666C5.93706 20.1666 1.83301 16.0625 1.83301 10.9999C1.83301 5.93731 5.93706 1.83325 10.9997 1.83325C16.0623 1.83325 20.1663 5.93731 20.1663 10.9999Z"
                  strokeWidth="1.83333"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  stroke="black"
                />
              </svg>
            </div>
            <div className="flex flex-col items-start gap-[5px] w-full overflow-hidden">
              <div className="flex items-center gap-2.5 w-fit overflow-hidden">
                <p className="text-[#1F1A1C] font-inter text-base font-semibold leading-[22px] w-fit">
                  Booking pending approval
                </p>
              </div>
              <p className="text-[#6B6468] font-inter text-sm leading-5 w-full">
                Your Seminar Hall booking moved to Pending Approval.
              </p>
            </div>
            <div className="flex flex-col items-end gap-1 w-fit overflow-hidden">
              <p className="text-[#6B6468] font-inter text-[13px] leading-[18px] w-fit">
                20 Oct 2026, 10:15 AM
              </p>
            </div>
          </div>
          <div className="bg-[#E3DEE0] w-full h-px"></div>
          <div className="flex py-[19px] px-6 items-center gap-4 w-full overflow-hidden">
            <div className="flex justify-center items-center rounded-[10px] w-11 h-11 overflow-hidden">
              <svg
                width="22"
                height="22"
                viewBox="0 0 22 22"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="shrink-0 w-[22px] h-[22px] overflow-hidden relative "
              >
                <path
                  d="M10.0833 11.9166H11V15.5833M14.6667 1.83325V4.58325M2.75 8.24992H19.25M7.33333 1.83325V4.58325M4.58333 2.74992H17.4167C18.4292 2.74992 19.25 3.57073 19.25 4.58325V17.4166C19.25 18.4291 18.4292 19.2499 17.4167 19.2499H4.58333C3.57081 19.2499 2.75 18.4291 2.75 17.4166V4.58325C2.75 3.57073 3.57081 2.74992 4.58333 2.74992Z"
                  strokeWidth="1.83333"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  stroke="black"
                />
              </svg>
            </div>
            <div className="flex flex-col items-start gap-[5px] w-full overflow-hidden">
              <div className="flex items-center gap-2.5 w-fit overflow-hidden">
                <p className="text-[#1F1A1C] font-inter text-base font-semibold leading-[22px] w-fit">
                  Booking request submitted
                </p>
              </div>
              <p className="text-[#6B6468] font-inter text-sm leading-5 w-full">
                Your Seminar Hall booking request was submitted.
              </p>
            </div>
            <div className="flex flex-col items-end gap-1 w-fit overflow-hidden">
              <p className="text-[#6B6468] font-inter text-[13px] leading-[18px] w-fit">
                20 Oct 2026, 10:15 AM
              </p>
            </div>
          </div>
          <div className="bg-[#E3DEE0] w-full h-px"></div>
          <div className="flex py-[19px] px-6 items-center gap-4 w-full overflow-hidden">
            <div className="flex justify-center items-center rounded-[10px] w-11 h-11 overflow-hidden">
              <svg
                width="22"
                height="22"
                viewBox="0 0 22 22"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="shrink-0 w-[22px] h-[22px] overflow-hidden relative "
              >
                <path
                  d="M12.8337 1.83325H5.50033C5.0141 1.83325 4.54778 2.02641 4.20396 2.37023C3.86015 2.71404 3.66699 3.18036 3.66699 3.66659V18.3333C3.66699 18.8195 3.86015 19.2858 4.20396 19.6296C4.54778 19.9734 5.0141 20.1666 5.50033 20.1666H16.5003C16.9866 20.1666 17.4529 19.9734 17.7967 19.6296C18.1405 19.2858 18.3337 18.8195 18.3337 18.3333V7.33325M12.8337 1.83325C13.1238 1.83278 13.4112 1.88972 13.6793 2.00079C13.9474 2.11186 14.1908 2.27487 14.3957 2.48042L17.6847 5.76942C17.8908 5.9743 18.0542 6.21799 18.1656 6.4864C18.277 6.75482 18.3341 7.04264 18.3337 7.33325M12.8337 1.83325V6.41659C12.8337 6.6597 12.9302 6.89286 13.1021 7.06477C13.2741 7.23668 13.5072 7.33325 13.7503 7.33325L18.3337 7.33325M9.16699 8.24992H7.33366M14.667 11.9166H7.33366M14.667 15.5833H7.33366"
                  strokeWidth="1.83333"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  stroke="black"
                />
              </svg>
            </div>
            <div className="flex flex-col items-start gap-[5px] w-full overflow-hidden">
              <div className="flex items-center gap-2.5 w-fit overflow-hidden">
                <p className="text-[#1F1A1C] font-inter text-base font-semibold leading-[22px] w-fit">
                  Approval letter uploaded
                </p>
              </div>
              <p className="text-[#6B6468] font-inter text-sm leading-5 w-full">
                approval_letter_techtalk.pdf was added to your booking.
              </p>
            </div>
            <div className="flex flex-col items-end gap-1 w-fit overflow-hidden">
              <p className="text-[#6B6468] font-inter text-[13px] leading-[18px] w-fit">
                20 Oct 2026, 10:10 AM
              </p>
            </div>
          </div>
          <div className="bg-[#E3DEE0] w-full h-px"></div>
          <div className="flex py-3 px-6 items-center bg-[rgba(122,31,61,0.21)] w-full overflow-hidden">
            <p className="text-[#7A1F3D] font-inter text-[13px] leading-[18px] w-fit">
              4 notifications
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}